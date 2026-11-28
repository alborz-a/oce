import '@testing-library/jest-dom/vitest';
import { describe, expect, it, vi } from 'vitest';

const gw = vi.hoisted(() => ({ value: { ready: true, crm: true, monitoring: true } }));
vi.mock('@/shared/hooks/useGwAccess', () => ({ useGwAccess: () => gw.value }));
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { MizitoNav } from '../components/MizitoNav';
import { useProjectContextStore } from '@/stores/useProjectContextStore';

describe('MizitoNav drawer items', () => {
  it('renders 9 items in order with expected hrefs and material icon names', () => {
    useProjectContextStore.getState().clearProject();
    render(
      <MemoryRouter>
        <MizitoNav />
      </MemoryRouter>,
    );
    const links = screen.getAllByRole('link');
    expect(links).toHaveLength(9);

    const expected = [
      { label: 'داشبورد', href: '/', icon: 'home' },
      { label: 'گفتگو', href: '/colleagues', icon: 'chat' },
      { label: 'پروژه‌ها', href: '/projects', icon: 'library_books' },
      { label: 'وظایف', href: '/tasks', icon: 'offline_pin' },
      { label: 'نامه‌ها', href: '/correspondence', icon: 'inbox' },
      { label: 'یادداشت\u200cهای من', href: '/notes', icon: 'assignment' },
      { label: 'همکارانم', href: '/colleagues', icon: 'people' },
      { label: 'پرونده مشتریان', href: '/customers', icon: 'perm_contact_calendar' },
      { label: 'مانیتورینگ', href: '/monitoring', icon: 'assessment' },
    ];

    expected.forEach((item, index) => {
      const link = links[index];
      expect(link).toHaveAttribute('href', item.href);
      expect(link).toHaveTextContent(item.label);
      expect(link?.querySelector('.mz-icon')?.textContent).toBe(item.icon);
    });
  });

  it('hides customer file and monitoring without gateway access', () => {
    gw.value = { ready: true, crm: false, monitoring: false };
    useProjectContextStore.getState().clearProject();
    render(
      <MemoryRouter>
        <MizitoNav />
      </MemoryRouter>,
    );
    expect(screen.getAllByRole('link')).toHaveLength(7);
    expect(screen.queryByText('پرونده مشتریان')).toBeNull();
    expect(screen.queryByText('مانیتورینگ')).toBeNull();
    gw.value = { ready: true, crm: true, monitoring: true };
  });
});
