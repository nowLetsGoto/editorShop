import AppKit
import Foundation

let repositoryRoot = URL(fileURLWithPath: CommandLine.arguments[1], isDirectory: true)
let iconsetURL = FileManager.default.temporaryDirectory
    .appendingPathComponent("local-editor-icon-\(UUID().uuidString).iconset", isDirectory: true)
let outputURL = repositoryRoot.appendingPathComponent("build/icon.icns")
try FileManager.default.createDirectory(at: iconsetURL, withIntermediateDirectories: true)
try FileManager.default.createDirectory(at: outputURL.deletingLastPathComponent(), withIntermediateDirectories: true)

defer { try? FileManager.default.removeItem(at: iconsetURL) }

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
    let scale = CGFloat(size) / 1024
    graphics.scaleBy(x: scale, y: scale)

    NSColor.clear.setFill()
    NSRect(x: 0, y: 0, width: 1024, height: 1024).fill()
    NSColor(calibratedRed: 0.08, green: 0.14, blue: 0.22, alpha: 1).setFill()
    NSBezierPath(roundedRect: NSRect(x: 48, y: 48, width: 928, height: 928), xRadius: 190, yRadius: 190).fill()

    NSColor(calibratedRed: 0.13, green: 0.22, blue: 0.32, alpha: 1).setFill()
    NSBezierPath(roundedRect: NSRect(x: 194, y: 208, width: 636, height: 608), xRadius: 52, yRadius: 52).fill()
    NSColor(calibratedRed: 0.26, green: 0.38, blue: 0.50, alpha: 1).setFill()
    NSBezierPath(roundedRect: NSRect(x: 194, y: 700, width: 636, height: 116), xRadius: 52, yRadius: 52).fill()
    NSColor(calibratedRed: 0.13, green: 0.22, blue: 0.32, alpha: 1).setFill()
    NSRect(x: 194, y: 700, width: 636, height: 56).fill()

    for (index, color) in [
        NSColor(calibratedRed: 1.0, green: 0.36, blue: 0.31, alpha: 1),
        NSColor(calibratedRed: 1.0, green: 0.74, blue: 0.28, alpha: 1),
        NSColor(calibratedRed: 0.30, green: 0.78, blue: 0.48, alpha: 1)
    ].enumerated() {
        color.setFill()
        NSBezierPath(ovalIn: NSRect(x: 236 + index * 46, y: 738, width: 22, height: 22)).fill()
    }

    let code = "</>" as NSString
    code.draw(
        in: NSRect(x: 298, y: 374, width: 430, height: 216),
        withAttributes: [
            .font: NSFont.monospacedSystemFont(ofSize: 194, weight: .bold),
            .foregroundColor: NSColor(calibratedRed: 0.35, green: 0.77, blue: 1.0, alpha: 1)
        ]
    )

    context.flushGraphics()
    NSGraphicsContext.restoreGraphicsState()
    let png = bitmap.representation(using: .png, properties: [:])!
    try png.write(to: iconsetURL.appendingPathComponent(filename), options: .atomic)
}

let process = Process()
process.executableURL = URL(fileURLWithPath: "/usr/bin/iconutil")
process.arguments = ["-c", "icns", "-o", outputURL.path, iconsetURL.path]
try process.run()
process.waitUntilExit()
if process.terminationStatus != 0 {
    throw NSError(domain: "LocalEditorIcon", code: Int(process.terminationStatus), userInfo: [NSLocalizedDescriptionKey: "iconutil failed"])
}
print("Generated build/icon.icns")
