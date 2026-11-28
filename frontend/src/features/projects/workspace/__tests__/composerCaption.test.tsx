import '@testing-library/jest-dom/vitest';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ProjectStreamComposer } from '../components/ProjectStreamComposer';

vi.mock('@/features/documents/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/documents/api')>();
  return {
    ...actual,
    uploadRoomFile: vi.fn().mockResolvedValue({ id: 'd1', name: 'plan.pdf' }),
  };
});

async function setup(roomKind: string) {
  const onSend = vi.fn().mockResolvedValue(undefined);
  render(
    <ProjectStreamComposer
      projectId="p1"
      roomId="r1"
      roomKind={roomKind}
      members={[]}
      tasks={[]}
      replyTo={null}
      onCancelReply={() => undefined}
      onSend={onSend}
    />,
  );
  fireEvent.change(screen.getByTestId('composer-file-input'), {
    target: { files: [new File(['x'], 'plan.pdf', { type: 'application/pdf' })] },
  });
  await waitFor(() => expect(screen.getByTestId('composer-attachments')).toBeInTheDocument());
  return { onSend, input: screen.getByTestId('composer-text-input') };
}

describe('caption required on file send', () => {
  it('project chat: hint shown and send disabled until caption passes', async () => {
    const { onSend, input } = await setup('project');
    expect(screen.getByTestId('composer-caption-hint')).toBeInTheDocument();
    expect(screen.getByTestId('composer-send-btn')).toBeDisabled();
    fireEvent.change(input, { target: { value: 'نقشه' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(onSend).not.toHaveBeenCalled();
    fireEvent.change(input, { target: { value: 'نقشه طبقه اول' } });
    expect(screen.queryByTestId('composer-caption-hint')).toBeNull();
    expect(screen.getByTestId('composer-send-btn')).toBeEnabled();
    fireEvent.keyDown(input, { key: 'Enter' });
    await waitFor(() => expect(onSend).toHaveBeenCalledTimes(1));
  });
  it('dm: no caption needed', async () => {
    await setup('dm');
    expect(screen.queryByTestId('composer-caption-hint')).toBeNull();
    expect(screen.getByTestId('composer-send-btn')).toBeEnabled();
  });
});
