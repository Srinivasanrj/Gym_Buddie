export async function saveText(name: string, text: string): Promise<void> {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' })), a = document.createElement('a');
  a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
export function removeTemp(uri: string): void { if (uri.startsWith('blob:')) URL.revokeObjectURL(uri); }
