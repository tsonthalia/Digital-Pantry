export function summarizeFeedback(message: string): string {
  const firstLine = message.trim().split(/\r?\n/, 1)[0].replace(/\s+/g, " ");
  const sentence = firstLine.split(/(?<=[.!?])\s+/, 1)[0].replace(/[.!?]+$/, "");
  if (sentence.length <= 60) return sentence || firstLine;

  const excerpt = sentence.slice(0, 57);
  const boundary = sentence[57] === " " ? excerpt.length : excerpt.lastIndexOf(" ");
  return (boundary > 0 ? excerpt.slice(0, boundary) : excerpt) + "...";
}
