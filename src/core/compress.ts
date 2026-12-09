import * as pako from "pako";
import { ByteReader } from "./byteReader.js";

export function attemptDecompress(array: Uint8Array, byteLower: number, byteUpper: number): Uint8Array {
    const reader = new ByteReader(array, "big");
    reader.jump(byteLower);

    let magic = reader.u16();

    if (magic === 0x1172) {
        // console.log("Compressed");
        let decompressedSize = reader.u32();
        // console.log("Decompressed size", decompressedSize, "bytes");

        let compressedBin = reader.buffer.slice(byteLower + 2 + 4, byteUpper);
        let decompressedBin = pako.inflateRaw(compressedBin);

        if (decompressedBin && typeof decompressedBin !== "string") {
            return decompressedBin;
        } else {
            throw new Error(`Decompression failed or returned an invalid type: ${decompressedBin}`);
        }
    } else {
        console.warn("Attempted to decompress data that is not compressed");
        return reader.buffer.slice(byteLower + 2 + 4, byteUpper);
    }
}
