import { beforeEach, describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ProjectsScreen } from './ProjectsScreen';
import { useStore } from '../store/store';
import { db } from '../store/db';

describe('New project dialog', () => {
  beforeEach(async () => {
    await db.delete();
    await db.open();
    useStore.setState({ ready: false, projects: [], currentProjectId: null, history: {} });
    await useStore.getState().init();
  });

  it('asks the BOQ type before anything else, then creates the project', async () => {
    const user = userEvent.setup();
    render(<ProjectsScreen />);
    expect(screen.getByText('Mamta Verma Residence')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '+ New project' }));

    expect(screen.getByRole('group', { name: 'BOQ type' })).toBeInTheDocument();
    expect(screen.queryByLabelText('Project name')).not.toBeInTheDocument();
    for (const t of ['Furniture', 'Structure & Civil', 'Civil Finishes', 'Landscape', 'MEPF']) {
      expect(screen.getByRole('button', { name: new RegExp(t) })).toBeInTheDocument();
    }

    await user.click(screen.getByRole('button', { name: /Civil Finishes/ }));
    await user.type(screen.getByLabelText('Project name'), 'Villa B');
    await user.click(screen.getByRole('button', { name: 'Create project' }));

    const created = useStore.getState().projects.find((p) => p.name === 'Villa B')!;
    expect(created.boqType).toBe('FIN');
    expect(created.preparedBy).toBe('Scarlett Designs');
    expect(useStore.getState().currentProjectId).toBe(created.id);
  });
});
