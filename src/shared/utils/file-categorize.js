import { extname, basename, dirname } from 'path'
import { existsSync, mkdirSync, renameSync, statSync, utimesSync } from 'fs'

// 从URL或文件名中提取扩展名（处理查询参数）
const getFileExtension = (filename) => {
  // 移除URL查询参数
  const cleanFilename = filename.split('?')[0].split('#')[0]
  const ext = extname(cleanFilename).toLowerCase().replace('.', '')
  return ext
}

// 获取文件分类
const getFileCategory = (filename, categories) => {
  const ext = getFileExtension(filename)

  for (const [category, categoryConfig] of Object.entries(categories)) {
    if (categoryConfig.extensions && categoryConfig.extensions.includes(ext)) {
      return category
    }
  }

  return 'others'
}

// 构建分类后的文件路径
export const buildCategorizedPath = (originalPath, filename, categories, baseDir) => {
  const category = getFileCategory(filename, categories)
  const categoryConfig = categories[category]
  const folderName = categoryConfig && categoryConfig.name ? categoryConfig.name : category
  const categorizedDir = `${baseDir}/${folderName}`

  return {
    originalPath,
    categorizedPath: `${categorizedDir}/${filename}`,
    category,
    categorizedDir,
    folderName
  }
}

// 创建分类文件夹（如果不存在）
const createCategoryDirectory = (categorizedDir) => {
  try {
    if (!existsSync(categorizedDir)) {
      mkdirSync(categorizedDir, { recursive: true })
      console.log(`[Lerxu] Created category directory: ${categorizedDir}`)
      return true
    }
    return false
  } catch (error) {
    console.warn(`[Lerxu] Failed to create category directory: ${error.message}`)
    return false
  }
}

// 移动文件到分类文件夹
const moveFileToCategory = (originalPath, categorizedPath) => {
  try {
    // 目标文件夹已经在下载前创建，不需要再次创建

    // 移动文件
    if (existsSync(originalPath) && !existsSync(categorizedPath)) {
      let at, mt
      try {
        const st = statSync(originalPath)
        at = st.atime
        mt = st.mtime
      } catch (_) {}
      renameSync(originalPath, categorizedPath)
      try {
        if (at && mt) {
          utimesSync(categorizedPath, at, mt)
        }
      } catch (_) {}
      console.log(`[Lerxu] Moved file to category: ${originalPath} -> ${categorizedPath}`)
      return true
    } else if (existsSync(categorizedPath)) {
      console.log(`[Lerxu] File already exists in category: ${categorizedPath}`)
      return false
    } else {
      console.warn(`[Lerxu] Original file not found: ${originalPath}`)
      return false
    }
  } catch (error) {
    console.warn(`[Lerxu] Failed to move file to category: ${error.message}`)
    return false
  }
}

// 自动分类下载完成的文件
export const autoCategorizeDownloadedFile = (filePath, baseDir, categories) => {
  const filename = basename(filePath)
  const categorizedInfo = buildCategorizedPath(filePath, filename, categories, baseDir)

  createCategoryDirectory(categorizedInfo.categorizedDir)

  // 如果文件已经在分类文件夹中，不需要移动
  if (dirname(filePath) === dirname(categorizedInfo.categorizedPath)) {
    console.log(`[Lerxu] File already in category folder: ${filePath}`)
    return false
  }

  return moveFileToCategory(filePath, categorizedInfo.categorizedPath)
}
