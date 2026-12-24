import sharp from "sharp";
import {writeFile} from "node:fs/promises";

const sizes = [16,24,32,48,64,128,256];
const images = await Promise.all(sizes.map(size =>
  sharp("public/glowly.svg").resize(size,size).png().toBuffer()
));
const header = Buffer.alloc(6 + 16 * images.length);
header.writeUInt16LE(1,2);
header.writeUInt16LE(images.length,4);
let offset = header.length;
images.forEach((image,i)=>{
  const at = 6 + 16*i;
  header[at] = header[at+1] = sizes[i] % 256;
  header.writeUInt16LE(1,at+4);
  header.writeUInt16LE(32,at+6);
  header.writeUInt32LE(image.length,at+8);
  header.writeUInt32LE(offset,at+12);
  offset += image.length;
});
await writeFile("desktop/glowly.ico",Buffer.concat([header,...images]));

