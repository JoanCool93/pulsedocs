export function chunkText(text: string, chunkSize = 800, overlap = 150): string[]{
    const cleanText = text.replace(/\r\n/g, "\n").trim();
    if(cleanText.length <= chunkSize) return [cleanText];

    const chunks: string[] = []
    let start = 0;

    while (start < cleanText.length){
        const end = Math.min(start + chunkSize, cleanText.length);
        chunks.push(cleanText.slice(start, end).trim());
        if (end === cleanText.length) break;
        start += chunkSize - overlap;
    }

    return chunks;
}