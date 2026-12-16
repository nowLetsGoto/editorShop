import AppKit
import Foundation

// 桌面图标：黑色线框立方体 + 内部琥珀金网络节点。
//
// 所有绘制都在 1024×1024 的基准坐标系里完成，再整体缩放到目标尺寸，
// 保证各分辨率下几何关系完全一致。
//
// 为什么要按「逻辑点数」而不是像素数补偿线宽：
// 16pt@2x 和 16pt@1x 必须看起来一样，只是更清晰。若按像素补偿，
// 同一枚图标的 1x 与 2x 版本线宽会不同，Retina 上会突然变细。

let repositoryRoot = URL(fileURLWithPath: CommandLine.arguments[1], isDirectory: true)
let iconsetURL = FileManager.default.temporaryDirectory
    .appendingPathComponent("local-editor-icon-\(UUID().uuidString).iconset", isDirectory: true)
let outputURL = repositoryRoot.appendingPathComponent("build/icon.icns")
let previewURL = repositoryRoot.appendingPathComponent("build/icon-preview.png")
try FileManager.default.createDirectory(at: iconsetURL, withIntermediateDirectories: true)
try FileManager.default.createDirectory(at: outputURL.deletingLastPathComponent(), withIntermediateDirectories: true)

defer { try? FileManager.default.removeItem(at: iconsetURL) }

// (文件名, 像素边长, 逻辑点数)
let representations: [(String, Int, Int)] = [
    ("icon_16x16.png", 16, 16),
    ("icon_16x16@2x.png", 32, 16),
    ("icon_32x32.png", 32, 32),
    ("icon_32x32@2x.png", 64, 32),
    ("icon_128x128.png", 128, 128),
    ("icon_128x128@2x.png", 256, 128),
    ("icon_256x256.png", 256, 256),
    ("icon_256x256@2x.png", 512, 256),
    ("icon_512x512.png", 512, 512),
    ("icon_512x512@2x.png", 1024, 512)
]

func color(_ r: CGFloat, _ g: CGFloat, _ b: CGFloat) -> NSColor {
    NSColor(calibratedRed: r, green: g, blue: b, alpha: 1)
}

let ink = color(0.10, 0.11, 0.13)
let gold = color(0.86, 0.62, 0.24)
let paper = color(1, 1, 1)
let hairline = color(0.87, 0.88, 0.90)

// 立方体七个顶点：上方菱形四点 + 下方三点。
let cubeTop = NSPoint(x: 512, y: 158)
let cubeLeft = NSPoint(x: 224, y: 330)
let cubeRight = NSPoint(x: 800, y: 330)
let cubeCenter = NSPoint(x: 512, y: 502)
let cubeLeftBottom = NSPoint(x: 224, y: 674)
let cubeRightBottom = NSPoint(x: 800, y: 674)
let cubeBottom = NSPoint(x: 512, y: 846)

// 网络节点：从立方体中心交汇点向下展开，与参考图一致 ——
// 顶部 1 个、上排 2 个、中心 1 个、下排 2 个、底部 1 个。
let network = [
    NSPoint(x: 512, y: 502),
    NSPoint(x: 394, y: 584),
    NSPoint(x: 630, y: 584),
    NSPoint(x: 512, y: 650),
    NSPoint(x: 394, y: 724),
    NSPoint(x: 630, y: 724),
    NSPoint(x: 512, y: 790)
]

// 密集三角网：参考图里连线互相交叉，但不做完全图，
// 否则 16pt 下会糊成一整块金色。
let networkEdges: [(Int, Int)] = [
    (0, 1), (0, 2), (0, 3), (0, 4), (0, 5),
    (1, 2), (1, 3), (1, 4), (1, 5),
    (2, 3), (2, 4), (2, 5),
    (3, 4), (3, 5), (3, 6),
    (4, 5), (4, 6), (5, 6)
]

func line(_ a: NSPoint, _ b: NSPoint, color: NSColor, width: CGFloat) {
    let path = NSBezierPath()
    path.move(to: a)
    path.line(to: b)
    path.lineWidth = width
    path.lineCapStyle = .round
    color.setStroke()
    path.stroke()
}

func polygon(_ points: [NSPoint], color: NSColor, width: CGFloat) {
    let path = NSBezierPath()
    path.move(to: points[0])
    for point in points.dropFirst() { path.line(to: point) }
    path.close()
    path.lineWidth = width
    path.lineJoinStyle = .round
    path.lineCapStyle = .round
    color.setStroke()
    path.stroke()
}

var previewPNG: Data?

for (filename, size, points) in representations {
    let bitmap = NSBitmapImageRep(
        bitmapDataPlanes: nil,
        pixelsWide: size,
        pixelsHigh: size,
        bitsPerSample: 8,
        samplesPerPixel: 4,
        hasAlpha: true,
        isPlanar: false,
        colorSpaceName: .deviceRGB,
        bytesPerRow: 0,
        bitsPerPixel: 0
    )!
    bitmap.size = NSSize(width: size, height: size)
    NSGraphicsContext.saveGraphicsState()
    let context = NSGraphicsContext(bitmapImageRep: bitmap)!
    NSGraphicsContext.current = context
    context.imageInterpolation = .high
    let graphics = context.cgContext
    let scale = CGFloat(size) / 1024
    graphics.scaleBy(x: scale, y: scale)
    // AppKit 的绘制原点在左下，y 轴向上；这里所有坐标都按「y 向下」书写，
    // 所以翻一次 y，保证立方体顶点在上、网络在下，与参考图方向一致。
    graphics.translateBy(x: 0, y: 1024)
    graphics.scaleBy(x: 1, y: -1)

    // 线宽补偿：16pt 下 13px 基准线宽只有 0.2px，不补偿会整条消失。
    // 但补偿过头会让小尺寸下线框挤成实心色块，所以小尺寸走阶梯式上限。
    let compensation: CGFloat
    switch points {
    case ...16: compensation = 2.6
    case ...32: compensation = 2.0
    case ...128: compensation = 1.8
    default: compensation = 1
    }

    // 基准线宽按图元缩放同步收细；小尺寸不缩放，用较粗的基准保证可辨识度。
    let artBase: CGFloat = points <= 32 ? 13 : 9
    let cubeWidth = artBase * compensation
    let networkWidth = artBase * 0.55 * compensation
    let nodeRadius = artBase * 0.78 * compensation

    paper.setFill()
    NSRect(x: 0, y: 0, width: 1024, height: 1024).fill()

    // 圆角白底 + 一圈极淡描边：没有底板时，白色图标在浅色壁纸上会消失。
    let tile = NSBezierPath(roundedRect: NSRect(x: 52, y: 52, width: 920, height: 920),
                            xRadius: 210, yRadius: 210)
    paper.setFill()
    tile.fill()
    hairline.setStroke()
    tile.lineWidth = 5
    tile.stroke()

    // 图元围绕画布中心整体缩小：参考图里立方体只占画面约三分之一，
    // 直接按原尺寸画到图标里会撑满整个底板，在 Dock 里显得又大又挤。
    // 16/32pt 不缩放：图元缩到 0.62 后只有约 9px 宽，线框会退化成一两个
    // 亚像素被抗锯齿抹成浅灰（实测最深像素只有 #AAA）。小尺寸要保证可辨识度，
    // 宁可让图元占满底板，也不能糊成一团淡影。
    let artScale: CGFloat = points <= 32 ? 1 : 0.62
    graphics.saveGState()
    graphics.translateBy(x: 512, y: 512)
    graphics.scaleBy(x: artScale, y: artScale)
    graphics.translateBy(x: -512, y: -512)

    // 16/32pt 只画外六边形轮廓：内部的「中心交点→底点」竖棱在 32px 下
    // 会和金色网络重叠成一坨，去掉后反而更像一个通透的线框盒子。
    let outlineOnly = points <= 32
    if outlineOnly {
        polygon([cubeTop, cubeRight, cubeRightBottom, cubeBottom, cubeLeftBottom, cubeLeft],
                color: ink, width: cubeWidth)
    } else {
        // 立方体线框：顶面菱形、两条外侧竖棱、底部两条棱、中央竖棱。
        polygon([cubeTop, cubeLeft, cubeCenter, cubeRight], color: ink, width: cubeWidth)
        line(cubeLeft, cubeLeftBottom, color: ink, width: cubeWidth)
        line(cubeRight, cubeRightBottom, color: ink, width: cubeWidth)
        line(cubeLeftBottom, cubeBottom, color: ink, width: cubeWidth)
        line(cubeRightBottom, cubeBottom, color: ink, width: cubeWidth)
        line(cubeCenter, cubeBottom, color: ink, width: cubeWidth)
    }

    // 小尺寸逐级简化：七节点网络在 32pt 下就糊成一整块金色，
    // 必须按尺寸减到只剩最核心的识别特征，线框立方体才不会被金色盖住。
    // 16pt：立方体中心一个金色节点；
    // 32pt：三个节点构成三角关系，保留「互联」的语义；
    // 128pt 及以上：完整网络。
    let visibleNodes: [Int]
    let visibleEdges: [(Int, Int)]
    switch points {
    case ...16:
        visibleNodes = [3]
        visibleEdges = []
    case ...32:
        visibleNodes = [0, 4, 5]
        visibleEdges = [(0, 4), (0, 5), (4, 5)]
    default:
        visibleNodes = Array(network.indices)
        visibleEdges = networkEdges
    }

    // 先画连线再画节点，节点压在线上方才不会有线穿过圆圈。
    for (from, to) in visibleEdges {
        line(network[from], network[to], color: gold, width: networkWidth)
    }
    for index in visibleNodes {
        let point = network[index]
        let node = NSBezierPath(ovalIn: NSRect(
            x: point.x - nodeRadius,
            y: point.y - nodeRadius,
            width: nodeRadius * 2,
            height: nodeRadius * 2
        ))
        paper.setFill()
        node.fill()
        gold.setStroke()
        node.lineWidth = networkWidth * 1.2
        node.stroke()
    }

    graphics.restoreGState()
    context.flushGraphics()
    NSGraphicsContext.restoreGraphicsState()
    let png = bitmap.representation(using: .png, properties: [:])!
    if size == 1024 { previewPNG = png }
    try png.write(to: iconsetURL.appendingPathComponent(filename), options: .atomic)
}

if let previewPNG {
    try previewPNG.write(to: previewURL, options: .atomic)
}

let process = Process()
process.executableURL = URL(fileURLWithPath: "/usr/bin/iconutil")
process.arguments = ["-c", "icns", "-o", outputURL.path, iconsetURL.path]
try process.run()
process.waitUntilExit()
if process.terminationStatus != 0 {
    throw NSError(domain: "LocalEditorIcon", code: Int(process.terminationStatus), userInfo: [NSLocalizedDescriptionKey: "iconutil failed"])
}
print("Generated \(outputURL.path)")
