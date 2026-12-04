// MPD 控制台客户端：一个 macOS 原生外壳，把本机的控制台网页（http://127.0.0.1:3210）装进独立窗口。
// 作者 DamionH0108 · https://github.com/DamionH0108/mpd-desk · MIT 许可证，复制或改编时请保留这一行。
// - 自己带服务：启动时没有控制台服务就自己起一个（node server.mjs），之后每 15 秒看一眼，没了再拉起来；退出时只关自己起的那个。
// - 系统通知、Dock 角标：网页里的 Notification / navigator.setAppBadge 由下面注入的脚本转给原生接口。
// - 跳转：claude:// 交给 Claude app 打开；Jira 等外链交给默认浏览器；新窗口链接也交给默认浏览器。
// - 关窗口只是隐藏（后台照样提醒），点 Dock 图标再出来；⌘Q 才退出。
// - 自动更新（以 mpd-desk 仓库的提交为版本）：
//   · 仓库配了远程（upstream）就每 30 分钟 fetch，工作区干净且能快进时自动拉下来；
//   · 每分钟看一次仓库最新提交，变了就重启自己起的服务、刷新页面；
//   · desktop/ 有改动（外壳本身要重新打包）时，页面提示，用户点了才重新打包并重启。
import Cocoa
import UserNotifications
import WebKit

let info = Bundle.main.infoDictionary ?? [:]
let port = Int(info["MPDPort"] as? String ?? "") ?? 3210
let deskDir = info["MPDDeskDir"] as? String ?? (NSHomeDirectory() + "/LocalWork/Projects/mpd-desk")
let builtCommit = info["MPDBuildCommit"] as? String ?? ""
let baseURL = URL(string: "http://127.0.0.1:\(port)/")!
let logPath = NSHomeDirectory() + "/Library/Logs/mpd-desk.log"
let appPath = Bundle.main.bundlePath

// 网页一开始就注入：把通知和角标接到原生，告诉页面自己在客户端里（页面就不注册 service worker）
let bridgeJS = """
(function () {
  var post = function (m) { try { window.webkit.messageHandlers.mpd.postMessage(m); } catch (e) {} };
  function N(title, opts) {
    opts = opts || {};
    post({ type: 'notify', title: String(title || ''), body: String(opts.body || ''), url: String((opts.data && opts.data.url) || ''), tag: String(opts.tag || '') });
    this.onclick = null;
  }
  N.prototype.close = function () {};
  N.permission = 'granted';
  N.requestPermission = function () { return Promise.resolve('granted'); };
  window.Notification = N;
  navigator.setAppBadge = function (n) { post({ type: 'badge', count: Number(n) || 0 }); return Promise.resolve(); };
  navigator.clearAppBadge = function () { post({ type: 'badge', count: 0 }); return Promise.resolve(); };
  window.__MPD_NATIVE__ = true;
  window.__MPD_POST__ = post;
})();
"""

func findNode() -> String? {
  var cands: [String] = []
  if let n = info["MPDNodePath"] as? String { cands.append(n) }
  cands += ["/opt/homebrew/bin/node", "/usr/local/bin/node", "/usr/bin/node"]
  let nvm = NSHomeDirectory() + "/.nvm/versions/node"
  if let vs = try? FileManager.default.contentsOfDirectory(atPath: nvm) {
    cands += vs.sorted().reversed().map { "\(nvm)/\($0)/bin/node" }
  }
  return cands.first { FileManager.default.isExecutableFile(atPath: $0) }
}

// 同步跑 git（在后台队列里调用）：返回 (退出码, 输出)
@discardableResult
func gitRun(_ args: [String]) -> (Int32, String) {
  let p = Process()
  p.executableURL = URL(fileURLWithPath: "/usr/bin/git")
  p.arguments = ["-C", deskDir] + args
  let out = Pipe()
  p.standardOutput = out
  p.standardError = Pipe()
  do { try p.run() } catch { return (-1, "") }
  let data = out.fileHandleForReading.readDataToEndOfFile()
  p.waitUntilExit()
  return (p.terminationStatus, String(data: data, encoding: .utf8)?.trimmingCharacters(in: .whitespacesAndNewlines) ?? "")
}

final class AppDelegate: NSObject, NSApplicationDelegate, NSWindowDelegate, WKNavigationDelegate, WKUIDelegate, WKScriptMessageHandler, UNUserNotificationCenterDelegate {
  var window: NSWindow!
  var webView: WKWebView!
  var server: Process?
  var loaded = false
  var quitting = false
  var restarting = false
  var titleObserver: NSKeyValueObservation?
  var watchTimer: Timer?
  var updateTimer: Timer?
  // 自动更新的状态
  var serverCommit = ""      // 自己起的服务是从哪个提交起的
  var seenHead = ""          // 上次看到的仓库最新提交
  var lastFetch = Date.distantPast
  var pendingNotice: [String: Any]? = nil  // 页面载入后要告诉它的事（比如「已更新」）
  var shellUpdate: [String: Any]? = nil  // 外壳要重新打包：一直记着，每次页面载入完都提示，直到更新为止
  var shellNoticeFor = ""    // 当前页面已经提示过的提交，免得每分钟重复提示
  var hasUpstream = false
  var updatingShell = false

  func applicationDidFinishLaunching(_ notification: Notification) {
    buildMenu()
    buildWindow()
    let center = UNUserNotificationCenter.current()
    center.delegate = self
    center.requestAuthorization(options: [.alert, .sound, .badge]) { _, _ in }
    showMessage("正在启动控制台…", detail: "")
    DispatchQueue.global().async {
      let head = gitRun(["rev-parse", "HEAD"]).1
      DispatchQueue.main.async { self.seenHead = head }
    }
    ensureServer { ok in
      if ok { self.loadConsole() } else { self.showStartError() }
    }
    // 服务没了（比如别处起的那个被关掉）就自己拉起来
    watchTimer = Timer.scheduledTimer(withTimeInterval: 15, repeats: true) { _ in
      if self.restarting || self.updatingShell { return }
      self.ping { up in
        if !up && !(self.server?.isRunning ?? false) { self.ensureServer { ok in if ok && !self.loaded { self.loadConsole() } } }
      }
    }
    // 自动更新：每分钟看一次
    updateTimer = Timer.scheduledTimer(withTimeInterval: 60, repeats: true) { _ in self.checkUpdates(manual: false) }
    DispatchQueue.main.asyncAfter(deadline: .now() + 8) { self.checkUpdates(manual: false) }
  }

  func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { false }

  func applicationShouldHandleReopen(_ sender: NSApplication, hasVisibleWindows flag: Bool) -> Bool {
    window.makeKeyAndOrderFront(nil)
    return true
  }

  func applicationWillTerminate(_ notification: Notification) {
    quitting = true
    if let s = server, s.isRunning { s.terminate() }
  }

  // 关窗口只隐藏，网页继续在后台跑（通知、角标照常）
  func windowShouldClose(_ sender: NSWindow) -> Bool {
    window.orderOut(nil)
    return false
  }

  // ---------- 窗口和菜单 ----------
  func buildWindow() {
    let cfg = WKWebViewConfiguration()
    let ucc = WKUserContentController()
    ucc.add(self, name: "mpd")
    ucc.addUserScript(WKUserScript(source: bridgeJS, injectionTime: .atDocumentStart, forMainFrameOnly: true))
    cfg.userContentController = ucc
    cfg.websiteDataStore = .default()
    webView = WKWebView(frame: .zero, configuration: cfg)
    webView.navigationDelegate = self
    webView.uiDelegate = self
    webView.allowsBackForwardNavigationGestures = true
    if #available(macOS 13.3, *) { webView.isInspectable = true }

    window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 1360, height: 880), styleMask: [.titled, .closable, .miniaturizable, .resizable], backing: .buffered, defer: false)
    window.title = "MPD 控制台"
    window.minSize = NSSize(width: 760, height: 520)
    window.contentView = webView
    window.delegate = self
    window.center()
    window.setFrameAutosaveName("MPDDeskMainWindow")
    window.makeKeyAndOrderFront(nil)
    titleObserver = webView.observe(\.title, options: [.new]) { [weak self] wv, _ in
      if let t = wv.title, !t.isEmpty { self?.window.title = t }
    }
    NSApp.activate(ignoringOtherApps: true)
  }

  func buildMenu() {
    let main = NSMenu()
    func add(_ title: String, _ items: [NSMenuItem]) {
      let top = NSMenuItem()
      let menu = NSMenu(title: title)
      items.forEach { menu.addItem($0) }
      top.submenu = menu
      main.addItem(top)
    }
    func item(_ t: String, _ a: Selector?, _ k: String, _ mods: NSEvent.ModifierFlags = [.command], target: AnyObject? = nil) -> NSMenuItem {
      let i = NSMenuItem(title: t, action: a, keyEquivalent: k)
      i.keyEquivalentModifierMask = mods
      i.target = target
      return i
    }
    add("MPD 控制台", [
      item("关于 MPD 控制台", #selector(NSApplication.orderFrontStandardAboutPanel(_:)), ""),
      item("检查更新", #selector(checkUpdatesNow), "u", target: self),
      .separator(),
      item("隐藏 MPD 控制台", #selector(NSApplication.hide(_:)), "h"),
      item("隐藏其他", #selector(NSApplication.hideOtherApplications(_:)), "h", [.command, .option]),
      .separator(),
      item("退出 MPD 控制台", #selector(NSApplication.terminate(_:)), "q"),
    ])
    add("编辑", [
      item("撤销", Selector(("undo:")), "z"),
      item("重做", Selector(("redo:")), "z", [.command, .shift]),
      .separator(),
      item("剪切", #selector(NSText.cut(_:)), "x"),
      item("复制", #selector(NSText.copy(_:)), "c"),
      item("粘贴", #selector(NSText.paste(_:)), "v"),
      item("全选", #selector(NSText.selectAll(_:)), "a"),
    ])
    add("显示", [
      item("重新载入", #selector(reloadPage), "r", target: self),
      item("后退", #selector(goBack), "[", target: self),
      item("前进", #selector(goForward), "]", target: self),
      .separator(),
      item("等你处理", #selector(goInbox), "1", target: self),
      item("看板", #selector(goBoard), "2", target: self),
    ])
    add("窗口", [
      item("最小化", #selector(NSWindow.performMiniaturize(_:)), "m"),
      item("关闭窗口", #selector(NSWindow.performClose(_:)), "w"),
      item("显示主窗口", #selector(showMain), "0", target: self),
    ])
    NSApp.mainMenu = main
  }

  @objc func reloadPage() {
    if loaded {
      webView.reload()
      return
    }
    ensureServer { ok in
      if ok { self.loadConsole() } else { self.showStartError() }
    }
  }
  @objc func goBack() { webView.goBack() }
  @objc func goForward() { webView.goForward() }
  @objc func goInbox() { setHash("#/") }
  @objc func goBoard() { setHash("#/board") }
  @objc func showMain() { window.makeKeyAndOrderFront(nil) }
  @objc func checkUpdatesNow() { checkUpdates(manual: true) }

  func setHash(_ hash: String) {
    guard loaded else { return }
    webView.evaluateJavaScript("location.hash = " + jsString(hash), completionHandler: nil)
  }

  func jsString(_ s: String) -> String {
    let data = try? JSONSerialization.data(withJSONObject: [s])
    let arr = data.flatMap { String(data: $0, encoding: .utf8) } ?? "[\"\"]"
    return String(arr.dropFirst().dropLast())
  }

  // 告诉页面一件事：页面里监听 mpd-native 事件
  func tellPage(_ detail: [String: Any]) {
    guard loaded, let data = try? JSONSerialization.data(withJSONObject: detail), let json = String(data: data, encoding: .utf8) else { return }
    webView.evaluateJavaScript("window.dispatchEvent(new CustomEvent('mpd-native', { detail: \(json) }))", completionHandler: nil)
  }

  func versionInfo() -> [String: Any] {
    ["type": "version", "built": String(builtCommit.prefix(9)), "running": String(serverCommit.prefix(9)), "head": String(seenHead.prefix(9)), "ownsServer": server?.isRunning ?? false, "upstream": hasUpstream]
  }

  // ---------- 控制台服务 ----------
  func ping(_ done: @escaping (Bool) -> Void) {
    var req = URLRequest(url: baseURL)
    req.timeoutInterval = 1.5
    URLSession.shared.dataTask(with: req) { _, resp, _ in
      let ok = (resp as? HTTPURLResponse)?.statusCode == 200
      DispatchQueue.main.async { done(ok) }
    }.resume()
  }

  func ensureServer(_ done: @escaping (Bool) -> Void) {
    ping { up in
      if up { return done(true) }
      guard self.startServer() else { return done(false) }
      self.waitForServer(tries: 50, done)
    }
  }

  func waitForServer(tries: Int, _ done: @escaping (Bool) -> Void) {
    ping { up in
      if up { return done(true) }
      if tries <= 0 || !(self.server?.isRunning ?? false) { return done(false) }
      DispatchQueue.main.asyncAfter(deadline: .now() + 0.3) { self.waitForServer(tries: tries - 1, done) }
    }
  }

  func startServer() -> Bool {
    guard let node = findNode() else { return false }
    let script = deskDir + "/server.mjs"
    guard FileManager.default.fileExists(atPath: script) else { return false }
    let p = Process()
    p.executableURL = URL(fileURLWithPath: node)
    p.arguments = [script]
    p.currentDirectoryURL = URL(fileURLWithPath: deskDir)
    var env = ProcessInfo.processInfo.environment
    env["PATH"] = (node as NSString).deletingLastPathComponent + ":/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin"
    env["MPD_DESK_PORT"] = String(port)
    // 打包时指定过的目录（见 build.sh），带给服务
    for (key, name) in [("MPDControlDir", "MPD_CONTROL_DIR"), ("MPDProjectsDir", "MPD_PROJECTS_DIR"), ("MPDNotesDir", "MPD_NOTES_DIR")] {
      if let v = info[key] as? String, !v.isEmpty { env[name] = v }
    }
    p.environment = env
    // 日志接着往后写；只有文件不存在时才新建（createFile 会把已有文件清空）
    if !FileManager.default.fileExists(atPath: logPath) { FileManager.default.createFile(atPath: logPath, contents: nil, attributes: nil) }
    if let fh = FileHandle(forWritingAtPath: logPath) {
      fh.seekToEndOfFile()
      p.standardOutput = fh
      p.standardError = fh
    }
    do { try p.run() } catch { return false }
    server = p
    serverCommit = gitRun(["rev-parse", "HEAD"]).1
    return true
  }

  // 重启自己起的服务（代码更新后），完了刷新页面
  func restartServer(_ done: @escaping (Bool) -> Void) {
    restarting = true
    if let s = server, s.isRunning { s.terminate() }
    func waitDown(_ n: Int) {
      if (server?.isRunning ?? false) && n > 0 {
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.2) { waitDown(n - 1) }
        return
      }
      server = nil
      ensureServer { ok in
        self.restarting = false
        done(ok)
      }
    }
    waitDown(25)
  }

  func loadConsole() {
    loaded = true
    webView.load(URLRequest(url: baseURL))
  }

  func showMessage(_ title: String, detail: String) {
    let esc = { (s: String) in s.replacingOccurrences(of: "&", with: "&amp;").replacingOccurrences(of: "<", with: "&lt;") }
    let html = """
    <html><head><meta charset="utf-8"><style>
    body{font:14px -apple-system,sans-serif;display:grid;place-items:center;height:100vh;margin:0;color:#4a4a52;background:#f5f5f2}
    @media (prefers-color-scheme: dark){body{background:#0e0e10;color:#b8b8bf}}
    div{max-width:560px;line-height:1.7} b{font-size:16px} code{font:12px ui-monospace,monospace}
    </style></head><body><div><b>\(esc(title))</b><p>\(detail)</p></div></body></html>
    """
    webView.loadHTMLString(html, baseURL: nil)
  }

  func showStartError() {
    loaded = false
    let node = findNode() ?? "（没找到 node）"
    showMessage("控制台服务没起来", detail: "node：<code>\(node)</code><br>目录：<code>\(deskDir)</code><br>日志：<code>\(logPath)</code><br><br>可以在终端里运行 <code>cd \(deskDir) &amp;&amp; node server.mjs</code> 看报错，好了以后按 ⌘R 重新载入。")
  }

  // ---------- 自动更新 ----------
  func checkUpdates(manual: Bool) {
    if restarting || updatingShell { return }
    DispatchQueue.global().async {
      // 1. 有远程就拉：每 30 分钟 fetch 一次（手动检查时立刻），工作区干净且能快进才拉
      var pulled = ""
      var pullNote = ""
      let upstream = gitRun(["rev-parse", "--abbrev-ref", "--symbolic-full-name", "@{u}"])
      let hasUp = upstream.0 == 0 && !upstream.1.isEmpty
      if hasUp && (manual || Date().timeIntervalSince(self.lastFetch) > 30 * 60) {
        self.lastFetch = Date()
        if gitRun(["fetch", "-q"]).0 == 0 {
          let head = gitRun(["rev-parse", "HEAD"]).1
          let up = gitRun(["rev-parse", "@{u}"]).1
          if !up.isEmpty && up != head {
            let clean = gitRun(["status", "--porcelain", "--untracked-files=no"]).1.isEmpty
            let ff = gitRun(["merge-base", "--is-ancestor", "HEAD", "@{u}"]).0 == 0
            if clean && ff && gitRun(["merge", "--ff-only", "-q", "@{u}"]).0 == 0 {
              pulled = String(up.prefix(9))
            } else if ff {
              pullNote = "远程有新版本，但本地有没提交的改动，没有自动拉取"
            } else {
              pullNote = "远程和本地分叉了，没有自动拉取"
            }
          }
        } else {
          pullNote = "拉取远程失败（网络或权限）"
        }
      }
      // 2. 看最新提交
      let head = gitRun(["rev-parse", "HEAD"]).1
      // 3. 外壳要不要重新打包：打包时的提交到现在，desktop/ 有没有改动
      var shellChanged = false
      if !builtCommit.isEmpty && !head.isEmpty && builtCommit != head {
        shellChanged = gitRun(["diff", "--quiet", builtCommit, head, "--", "desktop/"]).0 == 1
      }
      DispatchQueue.main.async {
        self.hasUpstream = hasUp
        if !pullNote.isEmpty { self.tellPage(["type": "update-note", "text": pullNote]) }
        let changed = !head.isEmpty && !self.seenHead.isEmpty && head != self.seenHead
        if !head.isEmpty { self.seenHead = head }
        if changed || (!pulled.isEmpty) {
          self.applyUpdate(head: head, pulled: !pulled.isEmpty)
        } else if manual {
          self.tellPage(["type": "update-note", "text": "已经是最新版本（\(String(head.prefix(9)))）"])
        }
        self.shellUpdate = shellChanged ? ["type": "shell-update", "from": String(builtCommit.prefix(9)), "to": String(head.prefix(9))] : nil
        // 这次要刷新页面的话，提示等页面载入完再发（didFinish 里），不然刷新就丢了
        if let s = self.shellUpdate, !changed, pulled.isEmpty, self.shellNoticeFor != head {
          self.shellNoticeFor = head
          self.tellPage(s)
        }
        self.tellPage(self.versionInfo())
      }
    }
  }

  // 仓库有新提交：自己起的服务重启、页面刷新；服务是别处起的就只刷新页面并提示
  func applyUpdate(head: String, pulled: Bool) {
    let short = String(head.prefix(9))
    let text = pulled ? "已从远程拉取并更新到 \(short)" : "已更新到 \(short)"
    if let s = server, s.isRunning {
      restartServer { ok in
        if ok {
          self.pendingNotice = ["type": "updated", "text": text]
          self.loadConsole()
        } else {
          self.showStartError()
        }
      }
    } else {
      pendingNotice = ["type": "updated", "text": "\(text)（服务不是客户端启动的，服务端代码要重启它才生效）"]
      webView.reload()
    }
  }

  // 外壳更新：重新打包到 ~/Applications，然后自己退出、由一个小脚本等我们退出后重新打开
  func updateShell() {
    if updatingShell { return }
    updatingShell = true
    tellPage(["type": "shell-updating"])
    let script = deskDir + "/desktop/build.sh"
    DispatchQueue.global().async {
      let p = Process()
      p.executableURL = URL(fileURLWithPath: "/bin/zsh")
      p.arguments = ["-lc", "'\(script)' --install"]
      var env = ProcessInfo.processInfo.environment
      if let node = findNode() { env["MPD_NODE"] = node; env["PATH"] = (node as NSString).deletingLastPathComponent + ":" + (env["PATH"] ?? "/usr/bin:/bin") }
      p.environment = env
      let out = Pipe()
      p.standardOutput = out
      p.standardError = out
      var ok = false
      var log = ""
      do {
        try p.run()
        let data = out.fileHandleForReading.readDataToEndOfFile()
        p.waitUntilExit()
        ok = p.terminationStatus == 0
        log = String(data: data, encoding: .utf8) ?? ""
      } catch {
        log = "\(error)"
      }
      DispatchQueue.main.async {
        if !ok {
          self.updatingShell = false
          self.tellPage(["type": "shell-update-failed", "text": String(log.suffix(600))])
          return
        }
        // 装好的新版在 ~/Applications；等这个进程退出后打开它
        let target = NSHomeDirectory() + "/Applications/MPD 控制台.app"
        let relaunch = Process()
        relaunch.executableURL = URL(fileURLWithPath: "/bin/sh")
        relaunch.arguments = ["-c", "sleep 1.5; /usr/bin/open \"$0\"", target]
        try? relaunch.run()
        NSApp.terminate(nil)
      }
    }
  }

  // ---------- 网页发来的消息：通知、角标、更新 ----------
  func userContentController(_ ucc: WKUserContentController, didReceive message: WKScriptMessage) {
    guard let m = message.body as? [String: Any], let type = m["type"] as? String else { return }
    if type == "badge" {
      let n = (m["count"] as? NSNumber)?.intValue ?? 0
      NSApp.dockTile.badgeLabel = n > 0 ? String(n) : nil
    } else if type == "notify" {
      let c = UNMutableNotificationContent()
      c.title = m["title"] as? String ?? "MPD 控制台"
      c.body = m["body"] as? String ?? ""
      c.sound = .default
      c.userInfo = ["url": m["url"] as? String ?? ""]
      let tag = (m["tag"] as? String).flatMap { $0.isEmpty ? nil : $0 } ?? UUID().uuidString
      UNUserNotificationCenter.current().add(UNNotificationRequest(identifier: tag, content: c, trigger: nil), withCompletionHandler: nil)
    } else if type == "update-shell" {
      updateShell()
    } else if type == "check-updates" {
      checkUpdates(manual: true)
    } else if type == "version?" {
      tellPage(versionInfo())
    }
  }

  // 页面载入完：补上版本信息和「已更新」提示
  func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
    guard loaded else { return }
    tellPage(versionInfo())
    if let s = shellUpdate {
      shellNoticeFor = seenHead
      tellPage(s)
    }
    if let n = pendingNotice {
      pendingNotice = nil
      DispatchQueue.main.asyncAfter(deadline: .now() + 0.5) { self.tellPage(n) }
    }
  }

  // 前台也弹横幅
  func userNotificationCenter(_ center: UNUserNotificationCenter, willPresent notification: UNNotification, withCompletionHandler completionHandler: @escaping (UNNotificationPresentationOptions) -> Void) {
    completionHandler([.banner, .sound])
  }

  // 点通知：窗口拿到前面，跳到对应需求
  func userNotificationCenter(_ center: UNUserNotificationCenter, didReceive response: UNNotificationResponse, withCompletionHandler completionHandler: @escaping () -> Void) {
    let url = response.notification.request.content.userInfo["url"] as? String ?? ""
    DispatchQueue.main.async {
      self.window.makeKeyAndOrderFront(nil)
      NSApp.activate(ignoringOtherApps: true)
      if let i = url.firstIndex(of: "#") { self.setHash(String(url[i...])) }
    }
    completionHandler()
  }

  // ---------- 链接 ----------
  func isConsole(_ url: URL) -> Bool {
    (url.host == "127.0.0.1" || url.host == "localhost") && (url.port ?? 80) == port
  }

  func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
    guard let url = action.request.url, let scheme = url.scheme?.lowercased() else { return decisionHandler(.allow) }
    if scheme == "claude" || scheme == "mailto" {
      NSWorkspace.shared.open(url)
      return decisionHandler(.cancel)
    }
    if (scheme == "http" || scheme == "https") && !isConsole(url) {
      NSWorkspace.shared.open(url)
      return decisionHandler(.cancel)
    }
    decisionHandler(.allow)
  }

  // target=_blank / window.open：交给默认浏览器（截图、录屏、外链都这样开）
  func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration, for action: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
    if let url = action.request.url { NSWorkspace.shared.open(url) }
    return nil
  }

  // 网页进程崩了就重新载入
  func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
    if loaded { webView.reload() }
  }
}

let app = NSApplication.shared
let delegate = AppDelegate()
app.delegate = delegate
app.setActivationPolicy(.regular)
app.run()
