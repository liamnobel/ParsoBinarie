import "./style.css";

import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { GUI } from "three/addons/libs/lil-gui.module.min.js";

import * as ParsoBinarie from "../../../src/index.js";
import { ModelTextureTypeEnum, ColorFormat, BitDepth } from "../../../src/core/types.js";

import { parseDataFromArray } from "../../../src/core/data.js";
import { methodRom, getRomOffsetAndSize } from "../../../src/formats/bk/rom.js";
import { attemptDecompress } from "../../../src/core/compress.ts";

const gui = new GUI();

import rom from "../../../binaries/rom/rom.z64?url";
const romResponse = await fetch(rom);
const romBuffer = await romResponse.arrayBuffer();
const romBytes = new Uint8Array(romBuffer);
const parsedRom = parseDataFromArray(romBytes, methodRom);
console.log(parsedRom);

// @ts-expect-error
const assets: { data: { offset: number; assetType: number } }[] = parsedRom.data.assetHeader.data.assets.data;

type LoadableAsset = {
    name: string;
    index: number;
    offsetLower: number;
    size: number;
};

const loadableAssets: LoadableAsset[] = [];
for (let i = 0; i < assets.length - 1; i++) {
    const thisAsset = assets[i];
    const nextAsset = assets[i + 1];

    const bytes = nextAsset.data.offset - thisAsset.data.offset;

    // TODO: pre-process what files are actually loadable based on asset type and signature
    if (thisAsset.data.assetType === 0x0000) {
        loadableAssets.push({
            name: `Asset ${i.toString(16).padStart(4, "0").toUpperCase()}`,
            index: i,
            offsetLower: thisAsset.data.offset,
            size: bytes,
        });
    }
}

// create a select dropdown of all loadable asset binaries using gui
const assetDropdown = gui.add(
    { asset: "" },
    "asset",
    loadableAssets.map((a) => a.name),
);

const autoLoadURL: string[] = [];
const autoLoadIndex: number[] = [];
// autoLoadIndex.push(0x146b, 0x146c); // TTC
// autoLoadIndex.push(0x07cd); // Beach Ending Sky
// autoLoadIndex.push(0x0348); // for RGBA32 fix (done)
autoLoadIndex.push(0x038a); // for skinning fix (todo)

import type { DisplayListData } from "../../../src/formats/bk/fast3dex.js";
import * as ColorUtils from "../../../src/core/color";

const responses = await Promise.all(autoLoadURL.map((url) => fetch(url)));
const buffers = await Promise.all(responses.map((response) => response.arrayBuffer()));
const bytesArray = buffers.map((buffer) => new Uint8Array(buffer));

const importScale = 1 / 200;

const debugPalette: number[] = [0xff0000ff, 0x00ff00ff, 0x0000ffff, 0x333333ff, 0x444444ff, 0x555555ff, 0x666666ff, 0x777777ff, 0x888888ff, 0x999999ff, 0xaaaaaaff, 0xbbbbbbff, 0xccccccff, 0xddddddff, 0xeeeeeeff, 0xffffffff];

// add file input via gui
gui.add(
    {
        loadFile: () => {
            const input = document.createElement("input");
            input.type = "file";
            input.accept = ".bin";
            input.onchange = async (event) => {
                const file = (event.target as HTMLInputElement).files?.[0];
                if (file) {
                    const arrayBuffer = await file.arrayBuffer();
                    const bytes = new Uint8Array(arrayBuffer);
                    addBinToScene(file.name, bytes, false);
                }
            };
            input.click();
        },
    },
    "loadFile",
).name("Load Model File");

export function callbackField(obj: Object, field: string, callback: (value: any) => void) {
    function recurse(obj: any) {
        if (obj && typeof obj === "object") {
            for (const key in obj) {
                if (key === field) {
                    // obj[key] = callback(obj[key]);
                    callback(obj[key]);
                } else {
                    recurse(obj[key]);
                }
            }
        }
    }

    recurse(obj);
}

//

const scene = new THREE.Scene();
const loadedModels = new Map<THREE.Group, () => void>();

/** Release a model's owned GPU resources, controls, and texture previews. */
export function unloadModel(group: THREE.Group) {
    loadedModels.get(group)?.();
}

export function unloadAllModels() {
    for (const group of loadedModels.keys()) unloadModel(group);
}

gui.add({ unloadAllModels }, "unloadAllModels").name("Unload All Models");
const camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.1, 1000);
const renderer = new THREE.WebGLRenderer();
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setClearColor(0x201020);
document.body.appendChild(renderer.domElement);
const startZoom = 10;
camera.position.z = startZoom;
camera.position.x = startZoom;
camera.position.y = startZoom;

// const pointLight = new THREE.PointLight(0xffffff, 50);
// scene.add(pointLight);

// const ambientLight = new THREE.AmbientLight(0xffffff, 0.1);
// scene.add(ambientLight);

// light helper
// const pointLightHelper = new THREE.PointLightHelper(pointLight);
// scene.add(pointLightHelper);

const controls = new OrbitControls(camera, renderer.domElement);

window.addEventListener("resize", () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
});

function loadIndex(index: number) {
    const selectedAsset = loadableAssets.find((a) => a.index === index);
    if (selectedAsset) {
        // @ts-expect-error
        const { offset, size } = getRomOffsetAndSize(parsedRom, selectedAsset.index);
        console.log(`Loading asset: ${selectedAsset.name}`);
        const decompressedBytes = attemptDecompress(romBytes, offset, offset + size);
        console.log(decompressedBytes);
        addBinToScene(selectedAsset.name, decompressedBytes, true);
    }
}

// onchange load the selected asset
assetDropdown.onChange((value: string) => {
    unloadAllModels();

    const selectedAsset = loadableAssets.find((a) => a.name === value);
    if (selectedAsset) {
        loadIndex(selectedAsset.index);
    }
});

autoLoadIndex.forEach((index) => {
    console.log(`Auto-loading asset with index: ${index}`);
    // Setting the dropdown triggers loading through its change handler.
    // set input dropdown to the auto-loaded asset
    const selectedAsset = loadableAssets.find((a) => a.index === index);
    if (selectedAsset) {
        assetDropdown.setValue(selectedAsset.name);
    }
});

function animate() {
    // move light in circle
    // pointLight.position.x = Math.sin(Date.now() * 0.001) * 5;
    // pointLight.position.z = Math.cos(Date.now() * 0.001) * 5;
    // pointLight.position.y = Math.sin(Date.now() * 0.001) * 5;

    requestAnimationFrame(animate);
    controls.update();
    renderer.render(scene, camera);
}
animate();

type Tile = {
    format: number;
    size: number;
    line: number;

    tmemOffset: number;
    palette: number;

    clampT: boolean;
    mirrorT: boolean;
    maskT: number;
    shiftT: number;

    clampS: boolean;
    mirrorS: boolean;
    maskS: number;
    shiftS: number;

    uls: number;
    ult: number;
    lrs: number;
    lrt: number;

    diagnosticEverSet: boolean;
    diagnosticEverDrawn: boolean;
};

type DisplayState = {
    textureEnabled: number;
    activeTile: number;
    level: number;
    textureScaleS: number;
    textureScaleT: number;

    tmem: Uint8Array;

    textureImage: {
        format: number;
        size: number;
        width: number;
        address: number;
    };

    tiles: Tile[];

    dirty: boolean;
};

// const defaultMaterial = new THREE.MeshStandardMaterial({
//     color: 0xcccccc,
// });

// const light = new THREE.DirectionalLight(0xffffff, 1);
// light.position.set(10, 10, 10);
// scene.add(light);

export function getTileWidth(tile: Tile): number {
    const coordWidth = ((tile.lrs - tile.uls) >>> 2) + 1;
    if (tile.maskS !== 0) return 1 << tile.maskS;
    else return coordWidth;
}

export function getTileHeight(tile: Tile): number {
    const coordHeight = ((tile.lrt - tile.ult) >>> 2) + 1;
    if (tile.maskT !== 0) return 1 << tile.maskT;
    else return coordHeight;
}

function getDisplayStateHash(displayState: DisplayState): string {
    const activeTile = displayState.tiles[displayState.activeTile];

    return activeTile.tmemOffset.toString() + "_" + displayState.textureImage.address;
}

function addBinToScene(filename: string, bin: Uint8Array, transparent: boolean) {
    const parsedData = ParsoBinarie.parseDataFromArray(bin, ParsoBinarie.methodModel);
    console.log(`Parsed Data for file: ${filename}`, parsedData.data);

    const group = new THREE.Group();
    scene.add(group);

    const folderDisplay = gui.addFolder(filename);
    const geometries = new Set<THREE.BufferGeometry>();
    const materialsToDispose = new Set<THREE.Material>();
    const textures = new Set<THREE.Texture>();
    const previews = document.createElement("div");
    document.body.appendChild(previews);

    loadedModels.set(group, () => {
        group.removeFromParent();
        folderDisplay.destroy();
        previews.remove();
        for (const texture of textures) texture.dispose();
        for (const material of materialsToDispose) material.dispose();
        for (const geometry of geometries) geometry.dispose();
        textures.clear();
        materialsToDispose.clear();
        geometries.clear();
        group.clear();
        loadedModels.delete(group);
        renderer.renderLists.dispose();
    });
    folderDisplay.add({ unload: () => unloadModel(group) }, "unload").name("Unload Model");
    folderDisplay.add(group, "visible").name("Visible");

    try {
        const groupRaw = folderDisplay.addFolder("Visibility");

        // model vertices visualization
        if (true) {
            callbackField(parsedData.data, "vertices", (value) => {
                console.log("Vertices:", value);

                const geometry = new THREE.BufferGeometry();
                geometries.add(geometry);

                geometry.setAttribute(
                    "position",
                    new THREE.Float32BufferAttribute(
                        value.data.flatMap((vert: any) => [vert.data.x * importScale, vert.data.y * importScale, vert.data.z * importScale]),
                        3,
                    ),
                );

                geometry.setAttribute(
                    "color",
                    new THREE.Float32BufferAttribute(
                        value.data.flatMap((vert: any) => [vert.data.cr_or_nx / 255, vert.data.cg_or_ny / 255, vert.data.cb_or_nz / 255, vert.data.ca / 255]),
                        4,
                    ),
                );

                const material = new THREE.PointsMaterial({
                    size: 10,
                    vertexColors: true,
                    sizeAttenuation: false,
                });

                materialsToDispose.add(material);
                const points = new THREE.Points(geometry, material);

                group.add(points);

                points.visible = false;
                groupRaw.add(points, "visible").name("Points");
            });
        }

        // all display list visualization (no texture emulation)
        if (false) {
            const geometry = new THREE.BufferGeometry();
            geometries.add(geometry);

            const positionArray: number[] = [];
            const colorArray: number[] = [];
            const indexArray: number[] = [];

            const vertexIndexOffsetBuffer = new Array(256).fill(-1);

            callbackField(parsedData.data, "vertices", (value) => {
                console.log("Vertex Data:", value);

                value.data.forEach((vert: any) => {
                    positionArray.push(vert.data.x * importScale, vert.data.y * importScale, vert.data.z * importScale);
                    colorArray.push(vert.data.cr_or_nx / 255, vert.data.cg_or_ny / 255, vert.data.cb_or_nz / 255);
                });
            });

            callbackField(parsedData.data, "gfxCommands", (value) => {
                console.log("Command Data:", value);

                // emulate all draw commands in order (naive)
                value.data.forEach((command: any) => {
                    switch (command.command) {
                        case "G_VTX": {
                            for (let i = 0; i < command.numberOfVertices; i++) {
                                vertexIndexOffsetBuffer[command.whereToWrite + i] = Number(command.segmentOffset >> 4) + i;
                            }
                            break;
                        }
                        case "G_TRI1": {
                            const vertex0 = vertexIndexOffsetBuffer[command.triA[0]];
                            const vertex1 = vertexIndexOffsetBuffer[command.triA[1]];
                            const vertex2 = vertexIndexOffsetBuffer[command.triA[2]];

                            indexArray.push(vertex0, vertex1, vertex2);

                            break;
                        }
                        case "G_TRI2": {
                            const vertex0 = vertexIndexOffsetBuffer[command.triA[0]];
                            const vertex1 = vertexIndexOffsetBuffer[command.triA[1]];
                            const vertex2 = vertexIndexOffsetBuffer[command.triA[2]];

                            indexArray.push(vertex0, vertex1, vertex2);

                            const vertex3 = vertexIndexOffsetBuffer[command.triB[0]];
                            const vertex4 = vertexIndexOffsetBuffer[command.triB[1]];
                            const vertex5 = vertexIndexOffsetBuffer[command.triB[2]];

                            indexArray.push(vertex3, vertex4, vertex5);

                            break;
                        }
                        default: {
                            break;
                        }
                    }
                });
            });

            geometry.setAttribute("position", new THREE.Float32BufferAttribute(positionArray, 3));
            geometry.setAttribute("color", new THREE.Float32BufferAttribute(colorArray, 4));
            geometry.setIndex(indexArray);

            geometry.computeVertexNormals();

            const material = new THREE.MeshStandardMaterial({
                vertexColors: true,
                side: THREE.FrontSide,
                roughness: 0.8,
                metalness: 0.0,
            });
            materialsToDispose.add(material);
            const mesh = new THREE.Mesh(geometry, material);
            group.add(mesh);

            groupRaw.add(mesh, "visible").name("Mesh");
        }

        // all display list visualization (with texture emulation)
        if (true) {
            const geometry = new THREE.BufferGeometry();
            geometries.add(geometry);

            const renderVertices: {
                position: THREE.Vector3;
                color: THREE.Color;
                alpha: number;
                uv: THREE.Vector2;
            }[] = [];

            const renderTriangles: {
                renderVertIndices: number[];
                materialIndex: number;
            }[] = [];

            const vertexIndexOffsetBuffer = new Array(256).fill(-1);

            const memoryMap = new Map<number, number>();

            const materials: THREE.Material[] = [];

            const displayState: DisplayState = {
                textureEnabled: 0,
                activeTile: 0,
                level: 0,
                textureScaleS: 1.0,
                textureScaleT: 1.0,

                tmem: new Uint8Array(4096),

                textureImage: {
                    address: 0,
                    format: 0,
                    size: 0,
                    width: 0,
                },

                tiles: Array.from({ length: 8 }, () => ({
                    format: 0,
                    size: 0,
                    line: 0,
                    tmemOffset: 0,
                    palette: 0,

                    clampT: false,
                    mirrorT: false,
                    maskT: 0,
                    shiftT: 0,

                    clampS: false,
                    mirrorS: false,
                    maskS: 0,
                    shiftS: 0,

                    uls: 0,
                    ult: 0,
                    lrs: 0,
                    lrt: 0,

                    diagnosticEverSet: false,
                    diagnosticEverDrawn: false,
                })),

                dirty: true,
            };

            const materialCache = new Map<string, number>();
            const getOrCreateMaterial = (hash: string): number => {
                const existingIndex = materialCache.get(hash);
                if (existingIndex !== undefined) {
                    return existingIndex;
                }

                let material: THREE.Material;

                if (displayState.textureEnabled !== 0) {
                    const texture = getTextureFromTMEM(displayState, previews);
                    textures.add(texture);
                    texture.colorSpace = THREE.SRGBColorSpace;

                    material = new THREE.MeshBasicMaterial({
                        map: texture,
                        vertexColors: true,
                        transparent: transparent,
                        alphaTest: 0.1,
                    });
                } else {
                    material = new THREE.MeshBasicMaterial({
                        vertexColors: true,
                        transparent: transparent,
                        alphaTest: 0.1,
                    });
                }

                const materialIndex = materials.length;

                materialsToDispose.add(material);
                materials.push(material);
                materialCache.set(hash, materialIndex);

                displayState.dirty = false;

                return materialIndex;
            };

            let cachedVertexData: {
                x: number;
                y: number;
                z: number;

                r: number;
                g: number;
                b: number;
                a: number;

                s: number;
                t: number;
            }[] = [];

            callbackField(parsedData.data, "vertices", (value) => {
                cachedVertexData = value.data.map((vert: any) => ({
                    x: vert.data.x,
                    y: vert.data.y,
                    z: vert.data.z,

                    r: vert.data.cr_or_nx,
                    g: vert.data.cg_or_ny,
                    b: vert.data.cb_or_nz,
                    a: vert.data.ca,

                    s: vert.data.s,
                    t: vert.data.t,
                }));
            });

            const emitVertex = (cacheIndex: number, displayState: DisplayState) => {
                const sourceIndex = vertexIndexOffsetBuffer[cacheIndex];
                const vert = cachedVertexData[sourceIndex];

                if (!vert) {
                    throw new Error(`Invalid vertex cache index ${cacheIndex}`);
                }

                const tile = displayState.tiles[displayState.activeTile];
                const tileW = getTileWidth(tile);
                const tileH = getTileHeight(tile);
                const scaleS = 512 / tileW;
                const scaleT = 512 / tileH;
                const uv = new THREE.Vector2((scaleS * vert.s + 256) / displayState.textureScaleS, (scaleT * vert.t + 256) / displayState.textureScaleT);
                // console.log("UV:", uv);

                const vertex = {
                    position: new THREE.Vector3(vert.x * importScale, vert.y * importScale, vert.z * importScale),
                    color: new THREE.Color(vert.r / 255, vert.g / 255, vert.b / 255),
                    alpha: vert.a / 255,
                    uv,
                };

                renderVertices.push(vertex);

                return vertex;
            };

            const emitTriangle = (tri: number[], displayState: DisplayState) => {
                const hash = getDisplayStateHash(displayState);
                const materialIndex = getOrCreateMaterial(hash);

                const renderVertStart = renderVertices.length;

                const [a, b, c] = tri;
                emitVertex(a, displayState);
                emitVertex(b, displayState);
                emitVertex(c, displayState);

                renderTriangles.push({
                    renderVertIndices: [renderVertStart, renderVertStart + 1, renderVertStart + 2],
                    materialIndex: materialIndex,
                });
            };

            const createMaterialGroups = (geometry: THREE.BufferGeometry, triangles: { materialIndex: number }[]) => {
                geometry.clearGroups();

                if (triangles.length === 0) {
                    return;
                }

                let groupStartTriangle = 0;
                let materialIndex = triangles[0].materialIndex;

                for (let i = 1; i <= triangles.length; i++) {
                    const nextMaterialIndex = triangles[i]?.materialIndex;

                    if (nextMaterialIndex !== materialIndex) {
                        const triangleCount = i - groupStartTriangle;

                        geometry.addGroup(groupStartTriangle * 3, triangleCount * 3, materialIndex);

                        groupStartTriangle = i;
                        materialIndex = nextMaterialIndex;
                    }
                }
            };

            let textureDataOffset = 0;
            callbackField(parsedData.data, "textureCount", (value) => {
                textureDataOffset = 0x40 + 0x10 * value;
                console.log("Texture Data Offset: 0x", textureDataOffset.toString(16));
            });

            callbackField(parsedData.data, "gfxCommands", (value) => {
                console.log("gfxCommands value:", value.data);

                const gfxCommands = value.data as DisplayListData[];

                console.log("EMULATING");

                gfxCommands.forEach((command: DisplayListData) => {
                    switch (command.command) {
                        case "G_CLEARGEOMETRYMODE":
                        case "G_SETGEOMETRYMODE":
                            // ignore
                            break;
                        case "G_VTX":
                        case "G_TRI1":
                        case "G_TRI2":
                            console.log("TRIS");
                            break;
                        case "G_TEXTURE":
                        case "G_SETTILESIZE":
                        case "G_SETTIMG":
                        case "G_SETTILE":
                        default:
                            // console.log("DisplayList command:", command);
                            break;
                    }

                    switch (command.command) {
                        case "G_CLEARGEOMETRYMODE": {
                            // console.log("G_CLEARGEOMETRYMODE command:", command);
                            break;
                        }

                        case "G_SETGEOMETRYMODE": {
                            // console.log("G_SETGEOMETRYMODE command:", command);
                            break;
                        }

                        case "G_VTX": {
                            for (let i = 0; i < command.numberOfVertices; i++) {
                                vertexIndexOffsetBuffer[command.whereToWrite + i] = Number(command.segmentOffset >> 4) + i;
                            }

                            break;
                        }

                        case "G_TRI1": {
                            emitTriangle(command.triA, displayState);
                            break;
                        }

                        case "G_TRI2": {
                            emitTriangle(command.triA, displayState);
                            emitTriangle(command.triB, displayState);
                            break;
                        }

                        case "G_TEXTURE": {
                            displayState.textureEnabled = command.textureEnable;
                            displayState.textureScaleS = command.scaleS;
                            displayState.textureScaleT = command.scaleT;
                            displayState.activeTile = command.tile;

                            displayState.dirty = true;
                            break;
                        }

                        case "G_SETTILESIZE": {
                            const tile = displayState.tiles[command.tile];
                            tile.uls = command.sLower;
                            tile.ult = command.tLower;
                            tile.lrs = command.sUpper;
                            tile.lrt = command.tUpper;

                            displayState.dirty = true;
                            break;
                        }

                        case "G_SETTIMG": {
                            displayState.textureImage.format = command.textureFormat;
                            displayState.textureImage.size = command.textureBitSize;
                            displayState.textureImage.width = command.width;
                            displayState.textureImage.address = command.segment - 0x02000000;

                            displayState.dirty = true;

                            // displayState.fakedTextureLookup = new Map<number, number>();
                            break;
                        }

                        case "G_SETTILE": {
                            // console.log("G_SETTILE command:", command);

                            // describe how the bytes in this tile are laid out
                            const tile = displayState.tiles[command.tile];

                            tile.format = command.colorFormat;
                            tile.size = command.bitCalcPower;

                            tile.line = command.numberOf64BitValuesPerRow;
                            tile.tmemOffset = command.tmemOffset;
                            tile.palette = command.palette;

                            tile.clampS = command.sClampAndMirror & 0b01 ? true : false;
                            tile.mirrorS = command.sClampAndMirror & 0b10 ? true : false;
                            tile.maskS = command.sWrapBits;
                            tile.shiftS = command.sShiftBits;

                            tile.clampT = command.tClampAndMirror & 0b01 ? true : false;
                            tile.mirrorT = command.tClampAndMirror & 0b10 ? true : false;
                            tile.maskT = command.tWrapBits;
                            tile.shiftT = command.tShiftBits;

                            tile.diagnosticEverSet = true;
                            break;
                        }

                        // case "G_LOADBLOCK": {
                        //     if (command.sLower !== 0 || command.tLower !== 0) {
                        //         throw new Error("G_LOADBLOCK sLower and tLower must be 0");
                        //     }

                        //     if (command.tile !== 7) {
                        //         throw new Error("G_LOADBLOCK can only be used with tile 7");
                        //     }

                        //     const srcOffset = displayState.textureImage.address;
                        //     // console.log("G_LOADBLOCK srcOffset:", srcOffset);

                        //     const tile = displayState.tiles[command.tile];
                        //     // tile.uls = command.sLower;
                        //     // tile.ult = command.tLower;

                        //     const numWordsTotal = command.sUpper + 1;
                        //     const numWordsInLine = (1 << 11) / command.dxt;
                        //     const numPixelsInLine = (numWordsInLine * 8 * 8) / Math.pow(4, tile.size);
                        //     tile.lrs = (numPixelsInLine - 1) << 2;
                        //     tile.lrt = (numWordsTotal / numWordsInLine / 4 - 1) << 2;

                        //     const calcW = getTileWidth(tile);
                        //     const calcH = getTileHeight(tile);
                        //     console.log("G_LOADBLOCK Calculated width and height:", calcW, calcH);

                        //     // const whereInTMEM = 0;
                        //     // tile.tmem = whereInTMEM;

                        //     const texelCount = command.sUpper + 1;
                        //     const bitsPerTexel = 4 << tile.size; // 4, 8, 16, 32
                        //     const byteCount = Math.ceil((texelCount * bitsPerTexel) / 8);

                        //     const size = byteCount;
                        //     console.log("G_LOADBLOCK Calculated size:", size);
                        //     const data = bin.buffer.slice(srcOffset + textureDataOffset, srcOffset + textureDataOffset + size);
                        //     // console.log("G_LOADBLOCK data:", Array.from(new Uint8Array(data)).map(byte => byte.toString(16)));
                        //     displayState.tmem.set(new Uint8Array(data), tile.tmem);

                        //     break;
                        // }

                        case "G_LOADBLOCK": {
                            const tile = displayState.tiles[command.tile];

                            const texelCount = command.sUpper + 1;

                            let bitsPerTexel = 4 << tile.size;
                            if (tile.format === ColorFormat.RGBA && tile.size === BitDepth.B4) {
                                console.warn("Using RGBA16 format for 4-bit RGBA texture");
                                bitsPerTexel = 32;
                            }
                            const byteCount = Math.ceil((texelCount * bitsPerTexel) / 8);

                            const srcOffset = textureDataOffset + displayState.textureImage.address;

                            // TMEM addresses in G_SETTILE are in 64-bit words.
                            const dstOffset = tile.tmemOffset * 8;
                            console.log("G_LOADBLOCK srcOffset:", srcOffset, "byteCount:", byteCount, "dstOffset:", dstOffset);

                            const data = new Uint8Array(bin.buffer, srcOffset, byteCount);

                            displayState.tmem.set(data, dstOffset);

                            displayState.dirty = true;

                            break;
                        }

                        case "G_LOADTLUT": {
                            const srcOffset = displayState.textureImage.address;

                            const tile = displayState.tiles[command.tile];

                            // TLUT entries are 16-bit.
                            const byteCount = command.colorCount * 2;

                            // G_SETTILE's TMEM address is in units of 64-bit words.
                            const dstOffset = tile.tmemOffset * 8;

                            const palleteDataBinOffset = srcOffset + textureDataOffset;
                            // console.log("G_LOADTLUT palette data offset: 0x", palleteDataBinOffset.toString(16));
                            const paletteData = new Uint8Array(bin.buffer, palleteDataBinOffset, byteCount);

                            displayState.tmem.set(paletteData, dstOffset);

                            displayState.dirty = true;
                            break;
                        }

                        case "G_SETOTHERMODE_L":
                        case "G_SETOTHERMODE_H":
                        case "G_DL":
                        case "G_ENDDL":
                        case "G_SETCOMBINE":
                        case "G_RDPPIPESYNC":
                        case "G_RDPLOADSYNC":
                        case "G_POPMTX":
                            // console.warn(`${command.command} command encountered:`, command);
                            break;

                        default:
                            throw new Error(`Unknown display command: ${command.command}`);
                            break;
                    }
                });

                // log tile end state
                // console.log("Tile end state:", displayState.tiles);
                // displayState.tiles.forEach((tile, index) => {
                //     console.log(`Tile ${index} diagnostic state: everSet=${tile.diagnosticEverSet}, everDrawn=${tile.diagnosticEverDrawn}`);
                // });
            });

            createMaterialGroups(geometry, renderTriangles);

            geometry.setAttribute(
                "position",
                new THREE.Float32BufferAttribute(
                    renderVertices.flatMap((v) => [v.position.x, v.position.y, v.position.z]),
                    3,
                ),
            );
            geometry.setAttribute(
                "color",
                new THREE.Float32BufferAttribute(
                    renderVertices.flatMap((v) => [v.color.r, v.color.g, v.color.b, v.alpha]),
                    4,
                ),
            );
            geometry.setAttribute(
                "uv",
                new THREE.Float32BufferAttribute(
                    renderVertices.flatMap((v) => [v.uv.x, v.uv.y]),
                    2,
                ),
            );

            geometry.computeVertexNormals();

            const mesh = new THREE.Mesh(geometry, materials);
            group.add(mesh);
        }

        // geo command emulation visualization
        if (false) {
        }
    } catch (error) {
        unloadModel(group);
        throw error;
    }
    return group;
}

bytesArray.forEach((bytes, index) => {
    console.log(`Processing bytes for example${index}.bin:`, bytes);
    addBinToScene(`example${index}.bin`, bytes, index === 1);
});

function getTextureFromTMEM(state: DisplayState, previews: HTMLElement): THREE.DataTexture {
    const tile = state.tiles[state.activeTile];
    tile.diagnosticEverDrawn = true;

    const width = getTileWidth(tile);
    const height = getTileHeight(tile);

    if (width <= 0 || height <= 0) {
        console.warn("Invalid texture dimensions:", "width =", width, "height =", height, "tile =", state.activeTile, tile);

        const checkerboard = new Uint8Array([255, 0, 255, 255, 0, 255, 0, 255, 0, 255, 0, 255, 255, 0, 255, 255]);

        const texture = new THREE.DataTexture(checkerboard, 2, 2, THREE.RGBAFormat, THREE.UnsignedByteType);

        texture.needsUpdate = true;

        return texture;
    }

    const byteReader = new DataView(state.tmem.buffer, state.tmem.byteOffset, state.tmem.byteLength);

    const rgba = new Uint8Array(width * height * 4);
    const byteWriter = new DataView(rgba.buffer);

    /*
     * G_SETTILE:
     *
     *   tmem = offset into TMEM in 64-bit words
     *   line = number of 64-bit words occupied by one row
     */
    const textureOffset = tile.tmemOffset * 8;
    let bytesPerLine = tile.line * 8;
    if (tile.format === ColorFormat.RGBA && tile.size === BitDepth.B32) {
        bytesPerLine = width * 4;
    }
    console.log("Texture offset:", textureOffset, "Bytes per line:", bytesPerLine);

    const writeColor = (x: number, y: number, color: number) => {
        const outputOffset = (y * width + x) * 4;
        byteWriter.setUint32(outputOffset, color, false);
    };

    let format: ModelTextureTypeEnum;

    switch (tile.format) {
        case ColorFormat.RGBA:
            switch (tile.size) {
                case BitDepth.B4:
                    console.warn("Unsupported RGBA 4-bit texture");
                case BitDepth.B16:
                    format = ModelTextureTypeEnum.RGBA16;
                    break;

                case BitDepth.B32:
                    format = ModelTextureTypeEnum.RGBA32;
                    break;

                default:
                    throw new Error(`Unsupported RGBA ${BitDepth[tile.size]} texture`);
            }
            break;

        case ColorFormat.CI:
            switch (tile.size) {
                case BitDepth.B4:
                    format = ModelTextureTypeEnum.CI4;
                    break;

                case BitDepth.B8:
                    format = ModelTextureTypeEnum.CI8;
                    break;

                default:
                    throw new Error(`Unsupported CI ${BitDepth[tile.size]} texture`);
            }
            break;

        case ColorFormat.IA:
            switch (tile.size) {
                case BitDepth.B8:
                    format = ModelTextureTypeEnum.IA8;
                    break;

                default:
                    throw new Error(`Unsupported IA ${BitDepth[tile.size]} texture`);
            }
            break;

        case ColorFormat.I:
            throw new Error(`Unsupported I ${BitDepth[tile.size]} texture`);

        default:
            throw new Error(`Unsupported texture format ${tile.format}`);
    }

    switch (format) {
        /*
         * CI4
         *
         * Each texel is a 4-bit index.
         *
         * CI4 selects one of 16 palettes using tile.palette.
         * Each palette contains 16 RGBA16 colors.
         *
         * TLUT starts at TMEM byte 0x800.
         *
         * Each CI4 palette occupies 0x80 bytes of TMEM address
         * space:
         *
         *   0x800 + palette * 0x80
         */
        case ModelTextureTypeEnum.CI4: {
            const paletteOffset = 0x800 + tile.palette * 0x80;

            const lut: number[] = [];

            for (let i = 0; i < 16; i++) {
                const colorData = byteReader.getUint16(paletteOffset + i * 2, false);

                lut.push(ColorUtils.R5G5B5A1toR8G8B8A8(colorData));
            }

            for (let y = 0; y < height; y++) {
                const rowOffset = textureOffset + y * bytesPerLine;

                for (let x = 0; x < width; x++) {
                    const texelByte = byteReader.getUint8(rowOffset + (x >> 1));

                    const paletteIndex = (x & 1) === 0 ? texelByte >> 4 : texelByte & 0x0f;

                    writeColor(x, y, lut[paletteIndex]);
                }
            }

            break;
        }

        /*
         * CI8
         *
         * Each texel is an 8-bit index into the complete
         * 256-entry TLUT.
         *
         * Unlike CI4, tile.palette is not used.
         */
        case ModelTextureTypeEnum.CI8: {
            const paletteOffset = 0x800;

            const lut: number[] = [];

            for (let i = 0; i < 256; i++) {
                const colorData = byteReader.getUint16(paletteOffset + i * 2, false);

                lut.push(ColorUtils.R5G5B5A1toR8G8B8A8(colorData));
            }

            for (let y = 0; y < height; y++) {
                const rowOffset = textureOffset + y * bytesPerLine;

                for (let x = 0; x < width; x++) {
                    const paletteIndex = byteReader.getUint8(rowOffset + x);

                    writeColor(x, y, lut[paletteIndex]);
                }
            }

            break;
        }

        /*
         * RGBA16
         *
         * 16-bit R5G5B5A1.
         */
        case ModelTextureTypeEnum.RGBA16: {
            for (let y = 0; y < height; y++) {
                const rowOffset = textureOffset + y * bytesPerLine;

                for (let x = 0; x < width; x++) {
                    const colorData = byteReader.getUint16(rowOffset + x * 2, false);

                    const color = ColorUtils.R5G5B5A1toR8G8B8A8(colorData);

                    writeColor(x, y, color);
                }
            }

            break;
        }

        /*
         * RGBA32
         *
         * NOTE:
         *
         * This is intentionally still the simplified implementation.
         *
         * Real RDP RGBA32 TMEM storage is banked differently from
         * <=16-bit textures. If G_LOADBLOCK/G_LOADTILE are changed
         * to accurately emulate physical TMEM layout, this decoder
         * needs to reconstruct RGBA32 from the two TMEM banks.
         */
        case ModelTextureTypeEnum.RGBA32: {
            for (let y = 0; y < height; y++) {
                const rowOffset = textureOffset + y * bytesPerLine;

                for (let x = 0; x < width; x++) {
                    const data = byteReader.getUint32(rowOffset + x * 4, false);
                    const r = data && data & 0x000000ff;
                    const g = data && (data & 0x0000ff00) >> 8;
                    const b = data && (data & 0x00ff0000) >> 16;
                    const a = data && (data & 0xff000000) >>> 24;
                    const color = (r << 24) | (g << 16) | (b << 8) | a;
                    /// canvas expects 0xRRGGBBAA

                    writeColor(x, y, color);
                }
            }

            break;
        }

        /*
         * IA8
         *
         * High nibble = intensity
         * Low nibble  = alpha
         */
        case ModelTextureTypeEnum.IA8: {
            for (let y = 0; y < height; y++) {
                const rowOffset = textureOffset + y * bytesPerLine;

                for (let x = 0; x < width; x++) {
                    const colorData = byteReader.getUint8(rowOffset + x);

                    const color = ColorUtils.I4A4toR8G8B8A8(colorData);

                    writeColor(x, y, color);
                }
            }

            break;
        }

        default:
            throw new Error(`Unsupported texture type ${format}`);
    }

    const texture = new THREE.DataTexture(rgba, width, height, THREE.RGBAFormat, THREE.UnsignedByteType);

    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;

    texture.magFilter = THREE.LinearFilter;
    texture.minFilter = THREE.LinearFilter;

    texture.needsUpdate = true;

    // make a debug canvas texture as well
    const debugCanvas = document.createElement("canvas");
    debugCanvas.width = width;
    debugCanvas.height = height;
    const debugCtx = debugCanvas.getContext("2d");
    if (debugCtx) {
        const imageData = debugCtx.createImageData(width, height);
        imageData.data.set(rgba);
        debugCtx.putImageData(imageData, 0, 0);
    }
    debugCanvas.style.border = "1px solid red";
    debugCanvas.title = width + "x" + height + " " + getDisplayStateHash(state) + " " + ModelTextureTypeEnum[format];
    previews.appendChild(debugCanvas);

    return texture;
}
