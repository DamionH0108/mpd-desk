// 画 MPD 控制台的图标（透明背景，按 macOS 图标规范：1024 画布里 824 的圆角方块，四周留白，带一点投影）。
// 用法：swift desktop/icon.swift <方案 A|B|C> <输出.png> [尺寸，默认 1024]
//       swift desktop/icon.swift preview <输出.png>   三个方案并排的对比图
import AppKit
import CoreGraphics
import ImageIO
import UniformTypeIdentifiers

func color(_ hex: UInt32, _ a: CGFloat = 1) -> CGColor {
  CGColor(red: CGFloat((hex >> 16) & 0xff) / 255, green: CGFloat((hex >> 8) & 0xff) / 255, blue: CGFloat(hex & 0xff) / 255, alpha: a)
}

func roundedRect(_ r: CGRect, _ radius: CGFloat) -> CGPath {
  CGPath(roundedRect: r, cornerWidth: radius, cornerHeight: radius, transform: nil)
}

// 在 1024 的坐标系里画（原点左下），s 是缩放
func drawIcon(_ ctx: CGContext, variant: String, s: CGFloat) {
  ctx.saveGState()
  ctx.scaleBy(x: s, y: s)
  let body = CGRect(x: 100, y: 100, width: 824, height: 824)
  let path = roundedRect(body, 186)

  // 投影
  ctx.saveGState()
  ctx.setShadow(offset: CGSize(width: 0, height: -14), blur: 34, color: color(0x000000, 0.32))
  ctx.addPath(path)
  ctx.setFillColor(color(0x4f46e5))
  ctx.fillPath()
  ctx.restoreGState()

  // 底色渐变
  let palette: [UInt32]
  switch variant {
  case "B": palette = [0x1e1b4b, 0x3730a3]
  case "C": palette = [0x7c3aed, 0xdb2777]
  default: palette = [0x4f46e5, 0x9333ea]
  }
  ctx.saveGState()
  ctx.addPath(path)
  ctx.clip()
  let space = CGColorSpaceCreateDeviceRGB()
  let grad = CGGradient(colorsSpace: space, colors: [color(palette[0]), color(palette[1])] as CFArray, locations: [0, 1])!
  ctx.drawLinearGradient(grad, start: CGPoint(x: 100, y: 924), end: CGPoint(x: 924, y: 100), options: [])
  // 顶部一层很淡的高光
  let highlight = CGGradient(colorsSpace: space, colors: [color(0xffffff, 0.22), color(0xffffff, 0)] as CFArray, locations: [0, 1])!
  ctx.drawRadialGradient(highlight, startCenter: CGPoint(x: 512, y: 980), startRadius: 0, endCenter: CGPoint(x: 512, y: 980), endRadius: 620, options: [])
  ctx.restoreGState()

  // 内描边，让边缘更利落
  ctx.addPath(roundedRect(body.insetBy(dx: 1.5, dy: 1.5), 185))
  ctx.setStrokeColor(color(0xffffff, 0.14))
  ctx.setLineWidth(3)
  ctx.strokePath()

  ctx.setLineCap(.round)
  ctx.setLineJoin(.round)
  switch variant {
  case "B":
    // 看板：三条泳道，卡片从上往下排；最后一条泳道的卡片打勾
    let lanes: [CGFloat] = [244, 442, 640]
    for x in lanes {
      ctx.addPath(roundedRect(CGRect(x: x, y: 250, width: 140, height: 520), 40))
      ctx.setFillColor(color(0xffffff, 0.12))
      ctx.fillPath()
    }
    let cards: [[CGFloat]] = [[640, 520, 400], [640, 520], [640]]
    for (i, ys) in cards.enumerated() {
      for (k, y) in ys.enumerated() {
        ctx.addPath(roundedRect(CGRect(x: lanes[i] + 16, y: y, width: 108, height: 96), 24))
        ctx.setFillColor(color(0xffffff, k == 0 ? 0.96 : 0.62))
        ctx.fillPath()
      }
    }
    ctx.move(to: CGPoint(x: 668, y: 690))
    ctx.addLine(to: CGPoint(x: 692, y: 666))
    ctx.addLine(to: CGPoint(x: 738, y: 714))
    ctx.setStrokeColor(color(0x16a34a))
    ctx.setLineWidth(18)
    ctx.strokePath()
  case "C":
    // 总控和执行线程：中间一个大节点，连着三个小节点
    let center = CGPoint(x: 512, y: 540)
    let kids = [CGPoint(x: 300, y: 330), CGPoint(x: 512, y: 280), CGPoint(x: 724, y: 330)]
    ctx.setStrokeColor(color(0xffffff, 0.75))
    ctx.setLineWidth(26)
    for k in kids {
      ctx.move(to: center)
      ctx.addLine(to: k)
    }
    ctx.strokePath()
    ctx.setFillColor(color(0xffffff))
    ctx.fillEllipse(in: CGRect(x: center.x - 118, y: center.y - 118, width: 236, height: 236))
    for k in kids { ctx.fillEllipse(in: CGRect(x: k.x - 62, y: k.y - 62, width: 124, height: 124)) }
    ctx.setFillColor(color(0x7c3aed))
    ctx.fillEllipse(in: CGRect(x: center.x - 46, y: center.y - 46, width: 92, height: 92))
  default:
    // 精致的 M：细一些的圆头笔画，中间折点放一个小圆点
    ctx.move(to: CGPoint(x: 300, y: 330))
    ctx.addLine(to: CGPoint(x: 300, y: 694))
    ctx.addLine(to: CGPoint(x: 512, y: 462))
    ctx.addLine(to: CGPoint(x: 724, y: 694))
    ctx.addLine(to: CGPoint(x: 724, y: 330))
    ctx.setStrokeColor(color(0xffffff))
    ctx.setLineWidth(76)
    ctx.strokePath()
    ctx.setFillColor(color(0xfde68a))
    ctx.fillEllipse(in: CGRect(x: 512 - 40, y: 462 - 40 - 6, width: 80, height: 80))
  }
  ctx.restoreGState()
}

func makeContext(_ w: Int, _ h: Int) -> CGContext {
  CGContext(data: nil, width: w, height: h, bitsPerComponent: 8, bytesPerRow: 0, space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
}

func save(_ ctx: CGContext, _ path: String) {
  let url = URL(fileURLWithPath: path) as CFURL
  let dest = CGImageDestinationCreateWithURL(url, UTType.png.identifier as CFString, 1, nil)!
  CGImageDestinationAddImage(dest, ctx.makeImage()!, nil)
  CGImageDestinationFinalize(dest)
}

let args = CommandLine.arguments
guard args.count >= 3 else {
  print("用法：swift icon.swift <A|B|C|preview> <输出.png> [尺寸]")
  exit(2)
}
if args[1] == "preview" {
  // 三个方案并排，上面深色底、下面浅色底，各配一个小号的看清细节
  let W = 1300, H = 760
  let ctx = makeContext(W, H)
  ctx.setFillColor(color(0x2a2622))
  ctx.fill(CGRect(x: 0, y: 380, width: W, height: 380))
  ctx.setFillColor(color(0xf2f1ee))
  ctx.fill(CGRect(x: 0, y: 0, width: W, height: 380))
  for (i, v) in ["A", "B", "C"].enumerated() {
    let x = CGFloat(60 + i * 410)
    for (row, y) in [CGFloat(420), CGFloat(40)].enumerated() {
      ctx.saveGState()
      ctx.translateBy(x: x, y: y)
      drawIcon(ctx, variant: v, s: 300.0 / 1024)
      ctx.restoreGState()
      ctx.saveGState()
      ctx.translateBy(x: x + 300, y: y + 20)
      drawIcon(ctx, variant: v, s: 64.0 / 1024)
      ctx.restoreGState()
      if row == 0 {
        let label = NSAttributedString(string: "方案 \(v)", attributes: [.font: NSFont.boldSystemFont(ofSize: 30), .foregroundColor: NSColor.white])
        NSGraphicsContext.saveGraphicsState()
        NSGraphicsContext.current = NSGraphicsContext(cgContext: ctx, flipped: false)
        label.draw(at: NSPoint(x: x + 290, y: y + 250))
        NSGraphicsContext.restoreGraphicsState()
      }
    }
  }
  save(ctx, args[2])
} else {
  let size = args.count > 3 ? Int(args[3]) ?? 1024 : 1024
  let ctx = makeContext(size, size)
  drawIcon(ctx, variant: args[1], s: CGFloat(size) / 1024)
  save(ctx, args[2])
}
