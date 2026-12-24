import { lazy, Suspense } from 'react'
import { Navigate, Route, Routes } from 'react-router-dom'

import { Analytics } from '@vercel/analytics/react'
import { Toaster } from 'sonner'

import { AppShell } from './components/AppShell'

const LandingPage = lazy(async () => ({ default: (await import('./pages/LandingPage')).LandingPage }))
const OpusLandingPage = lazy(async () => ({ default: (await import('./pages/OpusLandingPage')).OpusLandingPage }))
const ReadCoursePage = lazy(async () => ({ default: (await import('./pages/ReadCoursePage')).ReadCoursePage }))
const StudyHomePage = lazy(async () => ({ default: (await import('./study/pages/StudyHomePage')).StudyHomePage }))
const StudyCoursesPage = lazy(async () => ({ default: (await import('./study/pages/StudyCoursesPage')).StudyCoursesPage }))
const StudyKanaPage = lazy(async () => ({ default: (await import('./study/pages/StudyKanaPage')).StudyKanaPage }))
const StudySettingsPage = lazy(async () => ({ default: (await import('./study/pages/StudySettingsPage')).StudySettingsPage }))
const StudySessionPage = lazy(async () => ({ default: (await import('./study/pages/StudySessionPage')).StudySessionPage }))
const StudyReaderPage = lazy(async () => ({ default: (await import('./study/pages/StudyReaderPage')).StudyReaderPage }))
const StudyLibraryPage = lazy(async () => ({ default: (await import('./study/pages/StudyLibraryPage')).StudyLibraryPage }))
const LearnPage = lazy(async () => ({ default: (await import('./pages/LearnPage')).LearnPage }))
const ReadingCoursePage = lazy(async () => ({ default: (await import('./pages/ReadingCoursePage')).ReadingCoursePage }))
const ReadingLessonPage = lazy(async () => ({ default: (await import('./pages/ReadingLessonPage')).ReadingLessonPage }))
const CourseLessonPage = lazy(async () => ({ default: (await import('./pages/CourseLessonPage')).CourseLessonPage }))
const CourseReviewPage = lazy(async () => ({ default: (await import('./pages/CourseReviewPage')).CourseReviewPage }))
const HomePage = lazy(async () => ({ default: (await import('./pages/HomePage')).HomePage }))
const ImmersivePage = lazy(async () => ({ default: (await import('./pages/ImmersivePage')).ImmersivePage }))
const LiteracyPage = lazy(async () => ({ default: (await import('./pages/LiteracyPage')).LiteracyPage }))
const NotesPage = lazy(async () => ({ default: (await import('./pages/NotesPage')).NotesPage }))
const ProfilePage = lazy(async () => ({ default: (await import('./pages/ProfilePage')).ProfilePage }))
const ReviewPage = lazy(async () => ({ default: (await import('./pages/ReviewPage')).ReviewPage }))
const SongsPage = lazy(async () => ({ default: (await import('./pages/SongsPage')).SongsPage }))
const VocabPage = lazy(async () => ({ default: (await import('./pages/VocabPage')).VocabPage }))

function App() {
  return (
    <>
      <Routes>
        <Route path="/" element={<PageLoader><LandingPage /></PageLoader>} />
        <Route path="/opus" element={<PageLoader><OpusLandingPage /></PageLoader>} />
        {/* 日语只读课：独立全屏，不挂 AppShell 导航 */}
        <Route path="/read" element={<Suspense fallback={null}><ReadCoursePage /></Suspense>} />
        <Route path="/read/:lesson" element={<Suspense fallback={null}><ReadCoursePage /></Suspense>} />
        {/* 日语只读课 · 新版：独立全屏，样式和内容都在懒加载分包里 */}
        <Route path="/study" element={<StudyLoader><StudyHomePage /></StudyLoader>} />
        <Route path="/study/courses" element={<StudyLoader><StudyCoursesPage /></StudyLoader>} />
        <Route path="/study/kana" element={<StudyLoader><StudyKanaPage /></StudyLoader>} />
        <Route path="/study/settings" element={<StudyLoader><StudySettingsPage /></StudyLoader>} />
        <Route path="/study/session" element={<StudyLoader><StudySessionPage /></StudyLoader>} />
        <Route path="/study/reader" element={<StudyLoader><StudyReaderPage /></StudyLoader>} />
        <Route path="/study/library" element={<StudyLoader><StudyLibraryPage /></StudyLoader>} />
        <Route element={<AppShell />}>
          <Route path="/course" element={<PageLoader><ReadingCoursePage /></PageLoader>} />
          <Route path="/course/:day" element={<PageLoader><ReadingLessonPage /></PageLoader>} />
          <Route path="/learn" element={<PageLoader><LearnPage /></PageLoader>} />
          <Route path="/learn/review" element={<PageLoader><CourseReviewPage /></PageLoader>} />
          <Route path="/learn/:lessonId" element={<PageLoader><CourseLessonPage /></PageLoader>} />
          <Route path="/discover" element={<PageLoader><HomePage /></PageLoader>} />
          <Route path="/immersive" element={<PageLoader><ImmersivePage /></PageLoader>} />
          <Route path="/literacy" element={<PageLoader><LiteracyPage /></PageLoader>} />
          <Route path="/songs" element={<PageLoader><SongsPage /></PageLoader>} />
          <Route path="/notes" element={<PageLoader><NotesPage /></PageLoader>} />
          <Route path="/review" element={<PageLoader><ReviewPage /></PageLoader>} />
          <Route path="/vocab" element={<PageLoader><VocabPage /></PageLoader>} />
          <Route path="/profile" element={<PageLoader><ProfilePage /></PageLoader>} />
        </Route>
        <Route path="*" element={<Navigate replace to="/" />} />
      </Routes>
      <Toaster position="top-center" richColors closeButton />
      <Analytics />
    </>
  )
}

function PageLoader({ children }: { children: React.ReactNode }) {
  return <Suspense fallback={<div className="glassCard">正在打开学习内容…</div>}>{children}</Suspense>
}

function StudyLoader({ children }: { children: React.ReactNode }) {
  const paper = { minHeight: '100dvh', display: 'grid', placeItems: 'center', background: '#FBF9F5', color: '#6B665C' }
  return <Suspense fallback={<div style={paper}>正在打开…</div>}>{children}</Suspense>
}

export default App
