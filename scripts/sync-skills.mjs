/**
 * Claude Code looks for skills in `.claude/skills`, other agents in `.agents/skills`. The skills live in
 * the second folder; this script writes a short pointer to each of them into the first one. Links would
 * do the same, but Git on Windows turns them into plain text files.
 */
import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';

const SKILLS_FOLDER = '.agents/skills';
const POINTERS_FOLDER = '.claude/skills';

const names = await readdir(SKILLS_FOLDER);
const pointers = new Map(await Promise.all(names.map(async (name) => [name, await createPointer(name)])));

if (process.argv.includes('--check')) {
  await checkPointers();
} else {
  await writePointers();
}

async function createPointer(name) {
  const skill = (await readFile(`${SKILLS_FOLDER}/${name}/SKILL.md`, 'utf8')).replaceAll('\r\n', '\n');
  const frontmatter = skill.match(/^---\n[\s\S]*?\n---\n/)?.[0];
  if (!frontmatter?.includes(`\nname: ${name}\n`) || !frontmatter.includes('\ndescription: ')) {
    throw new Error(`${SKILLS_FOLDER}/${name}/SKILL.md needs a description and the name "${name}"`);
  }

  return `${frontmatter}
Read \`${SKILLS_FOLDER}/${name}/SKILL.md\` in the root of this repository and follow it. Paths in it are relative to its own folder.
`;
}

async function checkPointers() {
  const existingNames = await readdir(POINTERS_FOLDER);
  const outdatedNames = [];
  for (const name of new Set([...names, ...existingNames])) {
    const pointer = await readFile(`${POINTERS_FOLDER}/${name}/SKILL.md`, 'utf8').catch(() => '');
    if (pointer.replaceAll('\r\n', '\n') !== pointers.get(name)) {
      outdatedNames.push(name);
    }
  }

  if (outdatedNames.length) {
    console.error(`Run "npm run sync:skills": ${outdatedNames.join(', ')}`);
    process.exitCode = 1;
  }
}

async function writePointers() {
  await rm(POINTERS_FOLDER, { recursive: true, force: true });
  for (const [name, pointer] of pointers) {
    await mkdir(`${POINTERS_FOLDER}/${name}`, { recursive: true });
    await writeFile(`${POINTERS_FOLDER}/${name}/SKILL.md`, pointer);
  }
}
