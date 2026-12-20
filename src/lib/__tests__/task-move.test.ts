import { beforeEach, expect, it, vi } from 'vitest';
import { demoMoveTask, demoProject, demoUpdateTask, startDemoAuth } from '../demo';

vi.mock('@react-native-async-storage/async-storage', () => ({
  default: { setItem: vi.fn() },
}));

beforeEach(async () => { await startDemoAuth(); });

it('moves the same task with its notes and assignees and recalculates both projects', async () => {
  const source = 'project-pit';
  const destination = 'project-robot';
  const original = (await demoProject(source)).tasks.find((task) => task.id === 'task-1')!;
  for (const task of (await demoProject(destination)).tasks) {
    await demoUpdateTask(task.id, { status: 'done' });
  }
  await demoUpdateTask('task-4', { status: 'done' });
  expect((await demoProject(destination)).project?.status).toBe('done');
  await demoMoveTask(original.id, source, destination);
  const after = await demoProject(destination);
  expect(after.tasks.find((task) => task.id === original.id)).toEqual({
    ...original, project_id: destination, updated_at: expect.any(String),
  });
  expect(after.project?.status).toBe('active');
  const before = await demoProject(source);
  expect(before.tasks.some((task) => task.id === original.id)).toBe(false);
  expect(before.project?.status).toBe('on_hold');
});

it('rejects missing destinations and stale source projects', async () => {
  await expect(demoMoveTask('task-1', 'project-pit', 'missing')).rejects.toThrow();
  await expect(demoMoveTask('task-1', 'project-robot', 'project-pit')).rejects.toThrow();
  expect((await demoProject('project-pit')).tasks.some((task) => task.id === 'task-1')).toBe(true);
});
