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

let ink = color(0.08, 0.09, 0.11)
// 金色加深：浅金在 Dock 的 64px 显示下会被抗锯齿冲淡成近乎白色。
let gold = color(0.70, 0.42, 0.08)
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

// 网络节点：七个节点围绕立方体中心 (512, 502) 上下对称展开，垂直居中。
// 顶部 1 个、上排 2 个、中心 1 个、下排 2 个、底部 1 个。
// 展开范围占立方体宽度约 56%，足够撑起盒子，又不越出两侧竖棱。
let network = [
    NSPoint(x: 512, y: 300),
    NSPoint(x: 350, y: 380),
    NSPoint(x: 674, y: 380),
    NSPoint(x: 512, y: 502),
    NSPoint(x: 350, y: 625),
    NSPoint(x: 674, y: 625),
    NSPoint(x: 512, y: 705)
]

// 只连结构边，不画交叉对角线：交叉线在小尺寸下会叠成一团糊影。
// 七节点连成上下两个梯形 + 中轴 + 底部收口，网络关系仍然清楚。
let networkEdges: [(Int, Int)] = [
    (0, 1), (0, 2),        // 顶点到上排
    (1, 2), (1, 4), (2, 5), // 上横线 + 两侧竖边
    (3, 1), (3, 2), (3, 4), (3, 5), // 中心到四个角
    (4, 5), (4, 6), (5, 6)  // 下横线 + 底部收口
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
    case ...16: compensation = 2.0
    case ...32: compensation = 1.7
    case ...128: compensation = 1.05
    default: compensation = 1
    }

    // 图元保持完整尺寸，占底板约 72%：外部底板缩到标准大小后，
    // 内部图案必须够丰满，否则图标会显得空荡荡。
    let artBase: CGFloat = 17
    // 图元微缩到 0.9：完整尺寸时立方体顶点几乎贴到圆角底板边缘，
    // 留一点呼吸空间后，在 Dock 里仍显丰满，但不会顶到边。
    let artScale: CGFloat = 0.9
    let cubeWidth = artBase * compensation
    let networkWidth = artBase * 0.58 * compensation
    let nodeRadius = artBase * 0.66 * compensation

    paper.setFill()
    NSRect(x: 0, y: 0, width: 1024, height: 1024).fill()

    // 圆角白底收缩到 800/1024 ≈ 78%：macOS 系统图标的内容区就是这个比例，
    // 系统还会再套一层边距与圆角蒙版。底板画太大，Dock 里就会比别的应用大一圈。
    let tile = NSBezierPath(roundedRect: NSRect(x: 112, y: 112, width: 800, height: 800),
                            xRadius: 180, yRadius: 180)
    paper.setFill()
    tile.fill()
    hairline.setStroke()
    tile.lineWidth = 5
    tile.stroke()

    // 所有尺寸都用同一套图元、同一套几何：图案绝不随尺寸改变。
    // 清晰度靠的是每个尺寸独立绘制并补偿线宽，而不是砍掉细节。
    graphics.saveGState()
    graphics.translateBy(x: 512, y: 512)
    graphics.scaleBy(x: artScale, y: artScale)
    graphics.translateBy(x: -512, y: -512)

    // 立方体线框：顶面菱形、两条外侧竖棱、底部两条棱、中央竖棱。
    polygon([cubeTop, cubeLeft, cubeCenter, cubeRight], color: ink, width: cubeWidth)
    line(cubeLeft, cubeLeftBottom, color: ink, width: cubeWidth)
    line(cubeRight, cubeRightBottom, color: ink, width: cubeWidth)
    line(cubeLeftBottom, cubeBottom, color: ink, width: cubeWidth)
    line(cubeRightBottom, cubeBottom, color: ink, width: cubeWidth)
    line(cubeCenter, cubeBottom, color: ink, width: cubeWidth)

    // 先画连线再画节点，节点压在线上方才不会有线穿过圆圈。
    for (from, to) in networkEdges {
        line(network[from], network[to], color: gold, width: networkWidth)
    }
    // 实心节点：空心圆环缩小后环壁会消失，只剩一圈淡影。
    for point in network {
        let node = NSBezierPath(ovalIn: NSRect(
            x: point.x - nodeRadius,
            y: point.y - nodeRadius,
            width: nodeRadius * 2,
            height: nodeRadius * 2
        ))
        gold.setFill()
        node.fill()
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
