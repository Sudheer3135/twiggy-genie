// A real dish or restaurant name is a short title. Anything after a sentence break could be an instruction to the AI,
// so Genie neither reads nor says it.
export const plainName = (name: string): string => name.split(/[\n\r]|[.!?:;](?:\s|$)|[<>{}[\]]/, 1)[0]!.slice(0, 60).trim();
