import { expect, it } from 'vitest'
import { resolveAgentFolder } from '../src/main/agent/folder'

const a = { id: 'a', name: 'A', context: '# A' }, b = { id: 'b', name: 'B', context: '# B' }, c = { id: 'c', name: 'C', context: '# C' }

it('uses the pinned folder over the meeting folders', () => {
  expect(resolveAgentFolder({ pinned: 'b', meetingFolderIds: ['a'], contextFolders: [a, b] })).toEqual({ folder: b, pin: false })
})

it('falls through when the pinned folder has no context', () => {
  expect(resolveAgentFolder({ pinned: 'x', meetingFolderIds: ['a'], contextFolders: [a, b] })).toEqual({ folder: a, pin: true })
})

it('pins the only meeting folder with a context', () => {
  expect(resolveAgentFolder({ pinned: null, meetingFolderIds: ['x', 'c'], contextFolders: [a, b, c] })).toEqual({ folder: c, pin: true })
})

it('asks when two meeting folders have a context, listing them first in folder order', () => {
  expect(resolveAgentFolder({ pinned: null, meetingFolderIds: ['c', 'b'], contextFolders: [a, b, c] }))
    .toEqual({ choose: [{ id: 'b', name: 'B' }, { id: 'c', name: 'C' }, { id: 'a', name: 'A' }] })
})

it('asks among every context folder when the meeting is in none', () => {
  expect(resolveAgentFolder({ pinned: null, meetingFolderIds: [], contextFolders: [a, b] })).toEqual({ choose: [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }] })
})

it('offers nothing when no folder has a context', () => {
  expect(resolveAgentFolder({ pinned: null, meetingFolderIds: ['a'], contextFolders: [] })).toEqual({ choose: [] })
})
