// Usage: swift makemask.swift in.jpg out.png
// Writes an RGBA PNG the size of the input: R = foreground alpha (0..255), G = instance id * 40 (0 = background).
import Foundation
import Vision
import CoreImage
import ImageIO
import UniformTypeIdentifiers

let args = CommandLine.arguments
guard args.count == 3 else { print("usage: makemask in out"); exit(1) }
let inURL = URL(fileURLWithPath: args[1]), outURL = URL(fileURLWithPath: args[2])

guard let src = CGImageSourceCreateWithURL(inURL as CFURL, nil),
      let cg = CGImageSourceCreateImageAtIndex(src, 0, nil) else { print("cannot read"); exit(1) }
let W = cg.width, H = cg.height

let handler = VNImageRequestHandler(cgImage: cg, options: [:])
let req = VNGenerateForegroundInstanceMaskRequest()
do { try handler.perform([req]) } catch { print("vision error: \(error)"); exit(1) }
guard let obs = req.results?.first else { print("no subject found"); exit(2) }

var alpha = [Float](repeating: 0, count: W * H)
var inst = [UInt8](repeating: 0, count: W * H)
for id in obs.allInstances {
    let buf = try obs.generateScaledMaskForImage(forInstances: IndexSet(integer: id), from: handler)
    CVPixelBufferLockBaseAddress(buf, .readOnly)
    let bw = CVPixelBufferGetWidth(buf), bh = CVPixelBufferGetHeight(buf)
    let row = CVPixelBufferGetBytesPerRow(buf)
    let base = CVPixelBufferGetBaseAddress(buf)!
    for y in 0..<min(bh, H) {
        let p = base.advanced(by: y * row).assumingMemoryBound(to: Float32.self)
        for x in 0..<min(bw, W) {
            let v = p[x], i = y * W + x
            if v > alpha[i] { alpha[i] = v; if v > 0.5 { inst[i] = UInt8(min(id, 6)) } }
        }
    }
    CVPixelBufferUnlockBaseAddress(buf, .readOnly)
}

var px = [UInt8](repeating: 0, count: W * H * 4)
for i in 0..<(W * H) {
    px[i * 4] = UInt8(max(0, min(255, alpha[i] * 255)))
    px[i * 4 + 1] = inst[i] &* 40
    px[i * 4 + 2] = 0
    px[i * 4 + 3] = 255
}
let ctx = CGContext(data: &px, width: W, height: H, bitsPerComponent: 8, bytesPerRow: W * 4,
                    space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue)!
let outImg = ctx.makeImage()!
let dest = CGImageDestinationCreateWithURL(outURL as CFURL, UTType.png.identifier as CFString, 1, nil)!
CGImageDestinationAddImage(dest, outImg, nil)
CGImageDestinationFinalize(dest)
print("ok \(W)x\(H) instances=\(obs.allInstances.count)")
