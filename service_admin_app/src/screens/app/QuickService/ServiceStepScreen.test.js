import React from 'react';
import renderer, { act } from 'react-test-renderer';
import { Text } from 'react-native';
import { ServiceStepScreen } from './ServiceStepScreen';

let mockDraft;

jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn() }),
  useFocusEffect: jest.fn(),
}));

jest.mock('../../../api/resources', () => ({
  catalogApi: { addManufacturer: jest.fn() },
}));

jest.mock('../../../components/Button', () => ({ Button: () => null }));
jest.mock('../../../components/EmptyState', () => ({ EmptyState: () => null }));
jest.mock('../../../components/FlowScreen', () => {
  const ReactModule = require('react');
  const { View } = require('react-native');
  return {
    FlowScreen: ({ children }) => ReactModule.createElement(View, null, children),
  };
});
jest.mock('../../../components/Glyph', () => ({ Glyph: () => null }));
jest.mock('../../../components/Skeleton', () => ({ SkeletonStack: () => null }));
jest.mock('../../../components/TextField', () => ({ TextField: () => null }));
jest.mock('../../../components/ui/ErrorState', () => ({ ErrorState: () => null }));
jest.mock('../../../components/ui/PhotoPreviewGrid', () => ({ PhotoPreviewGrid: () => null }));
jest.mock('../../../components/ui/Select', () => ({ Select: () => null }));
jest.mock('../../../flows/FlowDraft', () => ({
  useFlowDraft: () => ({ draft: mockDraft, patch: jest.fn() }),
}));
jest.mock('../../../flows/useCompanySites', () => ({
  useCompanySites: () => ({
    sites: [],
    loading: false,
    error: null,
    reload: jest.fn(),
  }),
}));
jest.mock('../../../hooks/useAuth', () => ({
  useAuth: () => ({ company: null }),
}));
jest.mock('../../../utils/pickAttachments', () => ({ pickAttachmentPhotos: jest.fn() }));
jest.mock('../../../utils/pickServiceDocuments', () => ({ pickServiceDocuments: jest.fn() }));
jest.mock('../../../utils/errors', () => ({ getErrorMessage: (error) => error.message }));
jest.mock('../../../theme/ThemeContext', () => ({
  useTheme: () => ({
    colors: {
      border: 'gray',
      onAccent: 'white',
      primary: 'blue',
      primaryDark: 'darkblue',
      primaryLight: 'lightblue',
      text: 'black',
    },
    radius: { card: 8, chip: 8, md: 8 },
    type: { heading: {}, small: {}, label: {} },
  }),
}));
jest.mock('./ServiceFields', () => ({
  ServiceFieldInput: () => null,
  ServiceOptionCard: () => null,
  SiteOption: () => null,
}));
jest.mock('./ServicePriorityFields', () => ({ ServicePriorityFields: () => null }));

function screenText(tree) {
  return tree.root.findAllByType(Text)
    .map((node) => React.Children.toArray(node.props.children).join(''))
    .join(' ');
}

describe('ServiceStepScreen fixed charge visibility', () => {
  it('does not show the fixed charge card after moving to the next step', async () => {
    mockDraft = {
      categoryId: 'electrician',
      categoryName: 'Electrical',
      categoryCode: 'electrician',
      priorityLevel: 'standard',
      trail: [{
        type: 'choice',
        stepId: 'work-type',
        optionId: 'wire-fix',
        optionName: 'Wire fix',
      }],
      answers: {},
      steps: [
        {
          id: 'work-type',
          code: 'work_type',
          kind: 'choice',
          title: 'Step 1 — Work type',
          options: [{ id: 'wire-fix', name: 'Wire fix' }],
        },
        {
          id: 'details',
          code: 'details',
          kind: 'choice',
          title: 'Step 2 — Details',
          options: [{ id: 'detail', name: 'Detail' }],
        },
      ],
    };

    let tree;
    await act(async () => {
      tree = renderer.create(<ServiceStepScreen />);
    });

    expect(screenText(tree)).not.toContain('FIXED SERVICE CHARGE');
    act(() => tree.unmount());
  });
});
