async function nativePhoto(blob) {
  if (typeof createImageBitmap==='function') {
    try {return await createImageBitmap(blob);} catch {
      // Some supported formats can be opened by an image element only.
    }
  }
  const url=URL.createObjectURL(blob);
  try {
    return await new Promise((resolve,reject)=>{
      const image=new Image();
      image.onload=()=>resolve(image);
      image.onerror=()=>reject(Error('Image decoding failed.'));
      image.src=url;
    });
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function openPhoto(file) {
  try {
    return await nativePhoto(file);
  } catch {
    const header=new TextDecoder().decode(await file.slice(4,12).arrayBuffer());
    const heif=/\.(heic|heif)$/i.test(file.name) || /^image\/hei[cf](?:-sequence)?$/i.test(file.type) ||
      /^ftyp(?:heic|heix|hevc|hevx|heim|heis|hevm|hevs|mif1|msf1)/.test(header);
    if (heif) {
      try {
        const {heicTo}=await import('./vendor/heic-to-1.6.7/heic-to.js');
        const jpeg=await heicTo({blob:file,type:'image/jpeg',quality:.9});
        return await nativePhoto(jpeg);
      } catch {
        throw Error('This phone photo could not be converted. Try exporting it as JPEG and upload it again.');
      }
    }
    throw Error('Could not open this image. Try a JPEG, PNG, or WebP copy.');
  }
}

export async function encodePhoto(file) {
  if (!file.size || file.size>15*1024*1024) throw Error('Choose a photo no larger than 15 MB.');
  const image=await openPhoto(file);
  try {
    const width=image.naturalWidth || image.width;
    const height=image.naturalHeight || image.height;
    const canvas=document.createElement('canvas');
    const factor=Math.min(1,800/Math.max(width,height));
    canvas.width=Math.max(1,Math.round(width*factor));
    canvas.height=Math.max(1,Math.round(height*factor));
    const ctx=canvas.getContext('2d',{alpha:false});
    ctx.fillStyle='#ffffff';
    ctx.fillRect(0,0,canvas.width,canvas.height);
    ctx.drawImage(image,0,0,canvas.width,canvas.height);
    for (const quality of [.78,.62,.45,.30]) {
      const jpeg=canvas.toDataURL('image/jpeg',quality).split(',')[1];
      if (jpeg && jpeg.length<=190000) return jpeg;
    }
    throw Error('This photo is too detailed. Try a smaller image.');
  } finally {
    image.close?.();
  }
}
