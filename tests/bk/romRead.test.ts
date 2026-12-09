import Bun from "bun";

import { parseDataFromArray, writeDataToArray } from "../../src/core/data.ts";
import { methodRom, enumAssetType } from "../../src/formats/bk/rom.js";
import { attemptDecompress } from "../../src/core/compress.ts";
import { rm, mkdir } from "node:fs/promises";

console.log("Starting ROM read test...");

const fileURL = new URL("../../binaries/rom/rom.z64", import.meta.url);

const buffer: Uint8Array = new Uint8Array(await Bun.file(fileURL).arrayBuffer());

const parsedRom = parseDataFromArray(buffer, methodRom);

// const asset = parsedRom.data.assetHeader.data.assets.data[0];
// console.log("Parsed ROM:", asset.data.offset, asset.data.assetType);

// @ts-expect-error
const assets: { data: { offset: number; assetType: number } }[] = parsedRom.data.assetHeader.data.assets.data;

let lastType = undefined;
let typeCounts = new Map<number, number>();
let signatureCounts = new Map<number, number>();

// clear output
await rm("./output", { recursive: true }).catch(() => {});
await mkdir("./output");

let count = 0;
for (let i = 0; i < assets.length - 1; i++) {
    const thisAsset = assets[i];
    const nextAsset = assets[i + 1];

    const bytes = nextAsset.data.offset - thisAsset.data.offset;

    if (bytes > 0) {
        const romAddress = thisAsset.data.offset + 0x10cd0;
        // console.log(
        //     `Asset ${i.toString(16).padStart(4, "0")}:`,
        //     asset.data.offset.toString(16).padStart(8, "0"),
        //     "assetType:",
        //     asset.data.assetType.toString(16).padStart(8, "0"),
        //     bytes,
        //     "bytes",
        //     "ROM Address:",
        //     romAddress.toString(16).padStart(8, "0"),
        // );

        if (lastType !== thisAsset.data.assetType || thisAsset.data.assetType === 0x0002) {
            if (i !== 0) {
                console.log("Assets with data encountered:", count);
            }
            if (lastType !== undefined) {
                typeCounts.set(lastType, (typeCounts.get(lastType) || 0) + count);
            }
            count = 0;
            lastType = thisAsset.data.assetType;

            // export the first asset of each section to a separate file or log for inspection
            const assetDataPossiblyCompressed = buffer.slice(romAddress, romAddress + bytes);
            // attempt to decompress the asset data if it is compressed
            const decompressedData = attemptDecompress(buffer, romAddress, romAddress + bytes);
            // use the first 4 bytes as a signature
            const signature = decompressedData.slice(0, 4);
            const signatureAsU32 = signature[3] | (signature[2] << 8) | (signature[1] << 16) | (signature[0] << 24);

            const name = i.toString(16).padStart(4, "0");
            const outputURL = `./output/${name}_${signatureAsU32.toString(16).padStart(8, "0")}.bin`;
            await Bun.write(outputURL, decompressedData);

            console.log(`Asset section ${i.toString(16).padStart(4, "0").toUpperCase()}:`, "assetType:", thisAsset.data.assetType.toString(16).padStart(4, "0"), "assetTypeName:", enumAssetType[thisAsset.data.assetType]);
            signatureCounts.set(signatureAsU32, (signatureCounts.get(signatureAsU32) || 0) + 1);
        }

        count++;
    } else {
        // console.warn(`Asset ${i.toString(16).padStart(4, "0")}:`, "XXXXXXXX,", "assetType:", asset.data.assetType.toString(16).padStart(8, "0"));

        typeCounts.set(thisAsset.data.assetType, (typeCounts.get(thisAsset.data.assetType) || 0) + 1);
    }
}

// actual assets have a difference between their offset and the offset after
console.log(`Total valid assets: ${count}`);
console.log(
    `Unique asset types: ${Array.from(typeCounts.keys())
        .map((t) => `${t.toString(16).padStart(4, "0")} (${typeCounts.get(t)})`)
        .join(", ")}`,
);

// what (Sprites?) are at 0700, 0701, 0702, andf 0703
console.log(
    `Unique signatures:
    \n${Array.from(signatureCounts.keys())
        .map((s) => `${s.toString(16).padStart(8, "0")} (${signatureCounts.get(s)})`)
        .join("\n")}`,
);
