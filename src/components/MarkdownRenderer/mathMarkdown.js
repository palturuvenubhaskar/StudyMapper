/**
 * Convert LaTeX delimiters `\[...\]` and `\(...\)` to `$$...$$` and `$...$`
 * outside fenced code blocks and inline code spans so remark-math renders them.
 */
export function normalizeMathMarkdown(markdown) {
  if (typeof markdown !== 'string' || (!markdown.includes('\\[') && !markdown.includes('\\('))) {
    return markdown;
  }

  const segments = markdown.split(/(```[\s\S]*?```|`[^`\n]+`)/g);
  return segments
    .map((segment, index) => {
      if (index % 2 === 1) return segment;
      return segment
        .replace(/\\\[([\s\S]+?)\\\]/g, (_m, expr) => `\n$$\n${expr.trim()}\n$$\n`)
        .replace(/\\\((.+?)\\\)/g, (_m, expr) => `$${expr.trim()}$`);
    })
    .join('');
}
