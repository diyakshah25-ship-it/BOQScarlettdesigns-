import { describe, expect, it } from 'vitest';
import { useState } from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { NumberInput } from './ui';

function Box({ integer, start = null }: { integer?: boolean; start?: number | null }) {
  const [v, setV] = useState<number | null>(start);
  return <><NumberInput aria-label="box" integer={integer} value={v} onChange={setV} /><output>{v === null ? 'null' : String(v)}</output></>;
}

describe('NumberInput', () => {
  it('is a text box, so the mouse wheel and arrow keys have nothing to step', () => {
    render(<Box start={5} />);
    expect(screen.getByLabelText('box')).toHaveAttribute('type', 'text');
  });

  it('takes decimals and commas, ignores letters, and empty is null', async () => {
    render(<Box />);
    const box = screen.getByLabelText('box');
    await userEvent.type(box, '1,2a50.5');
    expect(box).toHaveValue('1,250.5');
    expect(screen.getByRole('status')).toHaveTextContent('1250.5');
    await userEvent.keyboard('{ArrowUp}{ArrowDown}');
    expect(screen.getByRole('status')).toHaveTextContent('1250.5');
    await userEvent.clear(box);
    expect(screen.getByRole('status')).toHaveTextContent('null');
  });

  it('takes whole numbers only when integer', async () => {
    render(<Box integer />);
    const box = screen.getByLabelText('box');
    await userEvent.type(box, '12.5');
    expect(screen.getByRole('status')).toHaveTextContent('125');
  });
});
