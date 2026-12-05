// swift -module-cache-path /tmp/temple-swift-cache tools/build_gif_atlas.swift
import Foundation
import ImageIO
import CoreGraphics
import UniformTypeIdentifiers

let directory = "content/images/textures/effects/"
let source = CGImageSourceCreateWithURL(URL(fileURLWithPath: directory + "blue_5.gif") as CFURL, nil)!
let count = CGImageSourceGetCount(source)
let first = CGImageSourceCreateImageAtIndex(source, 0, nil)!
let columns = Int(ceil(sqrt(Double(count))))
let rows = Int(ceil(Double(count) / Double(columns)))
let width = first.width, height = first.height
let context = CGContext(data: nil, width: width * columns, height: height * rows,
    bitsPerComponent: 8, bytesPerRow: width * columns * 4,
    space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
var durations: [Double] = []
for index in 0..<count {
    let frame = CGImageSourceCreateImageAtIndex(source, index, nil)!
    let properties = CGImageSourceCopyPropertiesAtIndex(source, index, nil)! as NSDictionary
    let gif = properties[kCGImagePropertyGIFDictionary] as? NSDictionary
    let duration = (gif?[kCGImagePropertyGIFUnclampedDelayTime] as? Double)
        ?? (gif?[kCGImagePropertyGIFDelayTime] as? Double) ?? 0.1
    durations.append(max(0.01, duration))
    context.draw(frame, in: CGRect(x: (index % columns) * width,
        y: (rows - 1 - index / columns) * height, width: width, height: height))
}
let output = CGImageDestinationCreateWithURL(URL(fileURLWithPath: directory + "blue_5_atlas.png") as CFURL,
    UTType.png.identifier as CFString, 1, nil)!
CGImageDestinationAddImage(output, context.makeImage()!, nil)
precondition(CGImageDestinationFinalize(output))
let metadata: [String: Any] = ["source": directory + "blue_5.gif",
    "texture": directory + "blue_5_atlas.png", "columns": columns, "rows": rows,
    "frameWidth": width, "frameHeight": height, "durations": durations]
let json = try JSONSerialization.data(withJSONObject: metadata, options: [.prettyPrinted, .sortedKeys])
try json.write(to: URL(fileURLWithPath: directory + "blue_5_atlas.json"))
print("Created atlas: \(count) frames, \(columns)x\(rows), \(durations.reduce(0,+)) seconds")
