/** 片假名转平假名、忽略大小写，搜「てれび」也能找到「テレビ」。 */
export const foldText = (text: string) =>
  text.normalize('NFKC').toLowerCase().replace(/[ァ-ヶ]/g, (char) => String.fromCharCode(char.charCodeAt(0) - 0x60)).trim()

/** query 需先经 foldText 处理。空查询匹配全部。 */
export const matches = (query: string, fields: readonly string[]) => query === '' || fields.some((field) => foldText(field).includes(query))
