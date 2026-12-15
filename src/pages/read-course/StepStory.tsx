import { ArrowRight, Languages } from 'lucide-react'
import { useState } from 'react'

import type { LessonContent, StoryLine } from '../../data/read-course'
import { CheckBlock } from './CheckBlock'
import { JaLine } from './JaLine'
import s from './read.module.css'

type Group = { as: StoryLine['as']; scene?: string; lines: StoryLine[] }

/** 连续的门牌 / 便条归成一组，其余每行自成一组。 */
function groupLines(lines: StoryLine[]): Group[] {
  const groups: Group[] = []
  for (const line of lines) {
    const last = groups.at(-1)
    const mergeable = line.as === 'plate' || line.as === 'note'
    if (last && mergeable && last.as === line.as && !line.scene) last.lines.push(line)
    else groups.push({ as: line.as, scene: line.scene, lines: [line] })
  }
  return groups
}

/**
 * 今日连载短文：像读电子书一样顺着读。
 * 忘了哪个词就点它；读完做 2 个剧情小判断；之后可以一键展开全文大白话对照。
 */
export function StepStory({ lesson, onFinish }: { lesson: LessonContent; onFinish: () => void }) {
  const [answered, setAnswered] = useState(0)
  const [showZh, setShowZh] = useState(false)
  const { story, real } = lesson
  const done = answered >= story.checks.length

  return (
    <div className={s.step} data-step="story">
      <p className={s.eyebrow}>今日连载 · {lesson.genre}</p>
      <h2 className={s.storyTitle}>{story.title}</h2>
      <p className={s.lead}>{story.setup}</p>
      <p className={s.tapHint}>忘了哪个词，轻点它一下。</p>

      <article className={s.story}>
        {groupLines(story.lines).map((group, index) => (
          <StoryGroup key={index} group={group} showZh={showZh} />
        ))}
      </article>

      {real ? (
        <aside className={s.real} data-real>
          <p className={s.realHead}>
            <b>顺便读一块真实的日本告示</b>
            <span>{real.where}</span>
          </p>
          <div className={s.realBoard} data-gloss-frame>
            {real.lines.map((line, index) => (
              <div key={index}>
                <p>
                  <JaLine ja={line.ja} />
                </p>
                {showZh ? <p className={s.zh}>{line.zh}</p> : null}
              </div>
            ))}
          </div>
          <p className={s.realNote}>{real.note}</p>
        </aside>
      ) : null}

      <section className={s.storyChecks}>
        <p className={s.eyebrow}>看懂了吗</p>
        {story.checks.slice(0, answered + 1).map((check, index) => (
          <CheckBlock key={index} check={check} onDone={() => setAnswered((value) => Math.max(value, index + 1))} />
        ))}
      </section>

      <div className={s.stepFoot}>
        {done ? (
          <button type="button" className={s.ghost} onClick={() => setShowZh((value) => !value)} aria-pressed={showZh} data-testid="toggle-zh">
            <Languages size={16} aria-hidden="true" />
            {showZh ? '收起大白话对照' : '展开全文大白话对照'}
          </button>
        ) : null}
        <button type="button" className={s.primary} disabled={!done} onClick={onFinish} data-testid="step-next">
          看本课小结
          <ArrowRight size={18} aria-hidden="true" />
        </button>
      </div>
    </div>
  )
}

function StoryGroup({ group, showZh }: { group: Group; showZh: boolean }) {
  const scene = group.scene ? <p className={s.scene}>{group.scene}</p> : null

  if (group.as === 'plate') {
    return (
      <>
        {scene}
        <div className={s.plates}>
          {group.lines.map((line, index) => (
            <div key={index} className={s.plate} data-gloss-frame>
              <JaLine ja={line.ja} />
              {showZh ? <span className={s.zh}>{line.zh}</span> : null}
            </div>
          ))}
        </div>
      </>
    )
  }

  if (group.as === 'note') {
    return (
      <>
        {scene}
        <div className={s.note} data-gloss-frame>
          {group.lines.map((line, index) => (
            <div key={index} className={s.noteLine}>
              <p>
                <JaLine ja={line.ja} />
              </p>
              {showZh ? <p className={s.zh}>{line.zh}</p> : null}
            </div>
          ))}
        </div>
      </>
    )
  }

  const line = group.lines[0]

  if (group.as === 'post') {
    return (
      <>
        {scene}
        <div className={s.post} data-me={line.me || undefined} data-gloss-frame>
          <div className={s.postHead}>
            <span className={s.avatar} aria-hidden="true">
              {line.who?.slice(0, 1)}
            </span>
            <b>{line.who}</b>
            <span>发了一条日推</span>
          </div>
          <p>
            <JaLine ja={line.ja} />
          </p>
          {showZh ? <p className={s.zh}>{line.zh}</p> : null}
        </div>
      </>
    )
  }

  return (
    <>
      {scene}
      <div className={s.say} data-me={line.me || undefined}>
        <span className={s.sayWho}>{line.who}</span>
        <div className={s.bubble} data-gloss-frame>
          <p>
            <JaLine ja={line.ja} />
          </p>
          {showZh ? <p className={s.zh}>{line.zh}</p> : null}
        </div>
      </div>
    </>
  )
}
