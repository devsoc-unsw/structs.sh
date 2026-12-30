import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export function summary(doc) {
  const lines = doc.split('\n');
  const headings = lines.flatMap((line, i) => /^## /.test(line) ? [i] : []);
  const start = headings.findLast(i => /^## (Status|Where things stand|At a glance|Next steps)\b/i.test(lines[i]));
  if (start === undefined) return headings.map(i => `${i + 1}: ${lines[i]}`).join('\n');
  const end = headings.find(i => i > start) ?? lines.length;
  const excerpt = lines.slice(start, Math.min(start + 40, end)).join('\n').trimEnd();
  return `${start + 1}: ${excerpt}` + (end > start + 40 ? '\n…' : '');
}

export function openFindings(doc, id) {
  const lines = doc.split('\n');
  const issues = lines.flatMap((line, i) => {
    const match = /^- \*\*(B\d+)\./.exec(line);
    return match ? [{ i, id: match[1] }] : [];
  });
  if (!id) return issues.filter(({ i }) => !/[([]Fixed\b/i.test(lines[i])).map(({ i }) => `${i + 1}: ${lines[i]}`).join('\n');
  const index = issues.findIndex(issue => issue.id === id);
  if (index < 0) throw new Error(`Unknown finding ${id}`);
  const start = issues[index].i;
  return `${start + 1}: ${lines.slice(start, issues[index + 1]?.i ?? lines.length).join('\n').trimEnd()}`;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const [mode, name, ref] = process.argv.slice(2);
  const topic = mode === 'findings' ? 'bombadil-findings' : name ?? 'roadmaps';
  if (!/^[a-z0-9-]+$/.test(topic)) throw new Error('Give a roadmap name from docs without the .md suffix');
  const path = `docs/${topic}.md`;
  const branch = ref ?? (!existsSync(path) && topic === 'structs-compiler' ? 'origin/structs-compiler' : undefined);
  const doc = branch ? execFileSync('git', ['show', '--end-of-options', `${branch}:${path}`], { encoding: 'utf8' }) : readFileSync(path, 'utf8');
  console.log(branch ? `${branch}:${path}` : path);
  console.log(mode === 'findings' ? openFindings(doc, name) : summary(doc));
}
