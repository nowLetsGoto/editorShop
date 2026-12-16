import AppKit
import Foundation

// 桌面图标直接取自 assets/icon-source.jpg，不再用代码重绘。
// 源图是 1024×1024，各尺寸按高质量插值缩小；iconutil 负责打包成 icns。

let repositoryRoot = URL(fileURLWithPath: CommandLine.arguments[1], isDirectory: true)
let sourceURL = repositoryRoot.appendingPathComponent("assets/icon-source.jpg")
let iconsetURL = FileManager.default.temporaryDirectory
    .appendingPathComponent("local-editor-icon-\(UUID().uuidString).iconset", isDirectory: true)
let outputURL = repositoryRoot.appendingPathComponent("build/icon.icns")
let previewURL = repositoryRoot.appendingPathComponent("build/icon-preview.png")

guard FileManager.default.fileExists(atPath: sourceURL.path) else {
    throw NSError(domain: "LocalEditorIcon", code: 1,
                  userInfo: [NSLocalizedDescriptionKey: "缺少图标源图：assets/icon-source.jpg"])
}

try FileManager.default.createDirectory(at: iconsetURL, withIntermediateDirectories: true)
try FileManager.default.createDirectory(at: outputURL.deletingLastPathComponent(), withIntermediateDirectories: true)

defer { try? FileManager.default.removeItem(at: iconsetURL) }

guard let source = NSImage(contentsOf: sourceURL),
      let sourceImage = source.cgImage(forProposedRect: nil, context: nil, hints: nil) else {
    throw NSError(domain: "LocalEditorIcon", code: 2,
                  userInfo: [NSLocalizedDescriptionKey: "无法读取图标源图"])
}

let representations: [(String, Int)] = [
    ("icon_16x16.png", 16),
    ("icon_16x16@2x.png", 32),
    ("icon_32x32.png", 32),
    ("icon_32x32@2x.png", 64),
    ("icon_128x128.png", 128),
    ("icon_128x128@2x.png", 256),
    ("icon_256x256.png", 256),
    ("icon_256x256@2x.png", 512),
    ("icon_512x512.png", 512),
    ("icon_512x512@2x.png", 1024)
]

var previewPNG: Data?

for (filename, size) in representations {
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

    // 关键：画布必须透明。之前虽把源图缩到 80%，却先把整张画布铺成白色；
    // JPEG 自带白底，外侧 20% 又和底色融成一整块白方形，所以在 Dock 里看起来没有变小。
    // 现在把完整源图放进 80% 的圆角内容区，外圈留透明边，保持图案不变，只缩小整体可见范围。
    graphics.clear(CGRect(x: 0, y: 0, width: size, height: size))
    let inset = CGFloat(size) * 0.10
    let contentRect = CGRect(
        x: inset,
        y: inset,
        width: CGFloat(size) - inset * 2,
        height: CGFloat(size) - inset * 2
    )
    let cornerRadius = CGFloat(size) * 0.17
    let roundedTile = CGPath(
        roundedRect: contentRect,
        cornerWidth: cornerRadius,
        cornerHeight: cornerRadius,
        transform: nil
    )
    graphics.addPath(roundedTile)
    graphics.clip()
    graphics.interpolationQuality = .high
    graphics.draw(sourceImage, in: contentRect)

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
    throw NSError(domain: "LocalEditorIcon", code: Int(process.terminationStatus),
                  userInfo: [NSLocalizedDescriptionKey: "iconutil failed"])
}
print("Generated \(outputURL.path)")
