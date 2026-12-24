import { FirstVisit } from '../components/home/FirstVisit.tsx'
import { Returning } from '../components/home/Returning.tsx'
import { Settings } from '../components/home/Settings.tsx'
import { StudyShell } from '../components/StudyShell.tsx'
import { usePageTitle } from '../hooks/usePageTitle.ts'
import { useStudyStore } from '../hooks/useStudyStore.ts'
import { isFirstVisit } from '../ui/route.ts'

export function StudyHomePage() {
  usePageTitle('学习')
  return <StudyShell><Home /></StudyShell>
}

function Home() {
  const first = useStudyStore((state) => isFirstVisit(state.progress))
  // 设置放在两种首页之外：导入存档会让首页换样子，「导入好了」的提示不能跟着消失。
  return (
    <main className="st-page st-home">
      {first ? <FirstVisit /> : <Returning />}
      <Settings />
    </main>
  )
}
