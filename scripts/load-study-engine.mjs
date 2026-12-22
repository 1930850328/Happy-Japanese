/**
 * 把 src/study/engine 的 TypeScript 逐文件转成 ESM 再用 Node 原生导入。
 * 只用项目本来就有的 typescript，不打包、不模拟浏览器：引擎碰了 DOM 就会直接报错。
 */
import { copyFile, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import ts from 'typescript'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
export const engineDir = join(root, 'src/study/engine')

export async function engineFiles() {
  const entries = await readdir(engineDir, { recursive: true })
  return entries.filter((name) => name.endsWith('.ts')).map((name) => join(engineDir, name))
}

export async function loadStudyEngine() {
  const base = join(root, 'node_modules/.tmp')
  await mkdir(base, { recursive: true })
  // 每次用独立目录，多个进程同时跑也不会互相覆盖。
  const out = await mkdtemp(join(base, 'study-engine-'))
  try {
    const content = 'src/generated/content'
    await mkdir(join(out, content), { recursive: true })
    for (const name of await readdir(join(root, content)))
      if (name.endsWith('.json')) await copyFile(join(root, content, name), join(out, content, name))
    await writeFile(join(out, 'package.json'), '{"type":"module"}')
    for (const file of await engineFiles()) {
      const { outputText } = ts.transpileModule(await readFile(file, 'utf8'), {
        compilerOptions: {
          module: ts.ModuleKind.ESNext,
          target: ts.ScriptTarget.ES2023,
          verbatimModuleSyntax: true,
          rewriteRelativeImportExtensions: true,
        },
        fileName: file,
      })
      const target = join(out, file.slice(root.length + 1)).replace(/\.ts$/, '.js')
      await mkdir(dirname(target), { recursive: true })
      await writeFile(target, outputText)
    }
    return await import(pathToFileURL(join(out, 'src/study/engine/index.js')).href)
  } finally {
    await rm(out, { recursive: true, force: true })
  }
}
