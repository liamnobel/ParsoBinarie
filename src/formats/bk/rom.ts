import { ByteReader } from "../../core/byteReader.js";
import { ByteWriter } from "../../core/byteWriter.js";
import { ParseContext, WriteContext, parseDataInternal } from "../../core/data.js";
import type { StructuredNode, Method, MethodCustom } from "../../core/types.js";
import pako from "pako";

const assetTableOffset = 0x5e90;
const assetOffset = 0x10cd0;

type RomData = {
    bytesBeforeAssets: Uint8Array;
    assetHeader: StructuredNode;
    bytesAfterAssets: Uint8Array;
};

export const enumAssetType: Record<number, string> = {
    0x0000: "Model",
    0x0001: "Sprite", // Uncompressed are Gloop bubble, Unknown0705, Note, Red Feather, Gold Feather, Sparkles
    0x0002: "Sprite (CI4)",
    0x0003: "Animation or Map or Button Inputs or Dialog or Music",
    0x0004: "Empty",
};

const methodAsset: Method = {
    type: "struct",
    fields: {
        offset: "u32",
        isCompressed: "u16",
        assetType: "u16",
    },
};

const methodAssetHeader: Method = {
    type: "struct",
    fields: {
        assetCount: "u32",
        pad: "u32",
        assets: {
            type: "arrayFieldLength",
            element: methodAsset,
            lengthField: "assetCount",
        },
    },
};

const readRom = (reader: ByteReader, parentContext: ParseContext): RomData => {
    const bytesBeforeAssets = reader.buffer.slice(0, assetTableOffset);

    reader.offset = assetTableOffset;

    const assetHeader = parseDataInternal(reader, methodAssetHeader, parentContext, { deferred: [] });

    const bytesAfterAssets = reader.buffer.slice(reader.offset);

    return {
        bytesBeforeAssets,
        assetHeader,
        bytesAfterAssets,
    };
};

const writeRom = (writer: ByteWriter, data: RomData, parentContext: WriteContext) => {
    writer.writeBytes(data.bytesBeforeAssets);
    writer.writeBytes(data.bytesAfterAssets);
};

export const methodRom: MethodCustom<RomData> = {
    type: "custom",
    read: readRom,
    write: writeRom,
};

export const getRomOffsetAndSize = (romData: RomData, index: number): { offset: number; size: number } => {
    console.log(`Getting ROM offset and size for asset index: ${index}`);

    // @ts-expect-error
    const assets = romData.data.assetHeader.data.assets.data;

    const thisAsset = assets[index];
    const nextAsset = assets[index + 1];

    const offset = thisAsset.data.offset + assetOffset;
    const size = nextAsset.data.offset - thisAsset.data.offset;

    return { offset, size };
};
