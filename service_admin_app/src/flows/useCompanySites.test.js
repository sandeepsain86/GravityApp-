import React from 'react';
import { act, create } from 'react-test-renderer';

const mockListSites = jest.fn();
const mockCompany = { id: 'company-1' };
jest.mock('../api/resources', () => ({
  siteApi: { list: (...args) => mockListSites(...args) },
}));
jest.mock('../hooks/useAuth', () => ({
  useAuth: () => ({ company: mockCompany }),
}));

const { useCompanySites } = require('./useCompanySites');

describe('useCompanySites', () => {
  let tree;
  let state;

  function Harness() {
    state = useCompanySites();
    return null;
  }

  beforeEach(() => {
    mockListSites.mockReset();
  });

  afterEach(() => {
    if (tree) act(() => tree.unmount());
    tree = null;
  });

  it('reports malformed site data without passing it to profile rendering', async () => {
    mockListSites.mockResolvedValue({ sites: { id: 'site-1' } });

    await act(async () => {
      tree = create(<Harness />);
    });

    expect(state.error).toBe('Could not load saved sites because the server returned invalid site data.');
    expect(state.sites).toEqual([]);
  });
});
