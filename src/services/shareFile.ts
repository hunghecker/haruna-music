import { Capacitor } from '@capacitor/core';

export const nativeShare = Capacitor.getPlatform() === 'android';

// A blob: download link is not handled by the Android WebView.
export async function saveFile(file: File) {
  if (nativeShare) {
    const [{ Directory, Filesystem }, { Share }] = await Promise.all([
      import('@capacitor/filesystem'),
      import('@capacitor/share'),
    ]);
    const data = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result).split(',')[1]);
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(file);
    });
    const { uri } = await Filesystem.writeFile({ path: file.name, data, directory: Directory.Cache });
    await Share.share({ files: [uri], dialogTitle: 'Chia sẻ hoặc lưu tệp' });
    return;
  }
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url;
  link.download = file.name;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 30000);
}
