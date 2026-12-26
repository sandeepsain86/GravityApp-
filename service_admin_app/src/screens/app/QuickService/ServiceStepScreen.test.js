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
let mockCompany = null;

jest.mock('../../../hooks/useAuth', () => ({
  useAuth: () => ({ company: mockCompany }),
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
      surface: 'white',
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

const workTypeSteps = [
  {
    id: 'work-type',
    code: 'work_type',
    kind: 'choice',
    title: 'Step 1 — Work type',
    options: [
      { id: 'wire-fix', name: 'Wire fix' },
      { id: 'other', name: 'Other' },
    ],
  },
  {
    id: 'details',
    code: 'details_electrician_wiring',
    kind: 'form',
    title: 'Step 2 — Details',
    fields: [{ id: 'notes', key: 'notes', label: 'Notes', type: 'textarea', required: false }],
  },
  {
    id: 'follow-up',
    code: 'follow_up',
    kind: 'choice',
    title: 'Step 3 — Follow up',
    options: [{ id: 'next', name: 'Next option' }],
  },
];

const completedTrail = [
  {
    type: 'choice',
    stepId: 'work-type',
    optionId: 'wire-fix',
    optionName: 'Wire fix',
  },
  {
    type: 'form',
    stepId: 'details',
    stepTitle: 'Step 2 — Details',
  },
  {
    type: 'choice',
    stepId: 'follow-up',
    optionId: 'next',
    optionName: 'Next option',
  },
];

describe('ServiceStepScreen charge visibility', () => {
  beforeEach(() => {
    mockCompany = null;
  });

  it('does not show the service charge after a work type is selected', async () => {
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
      steps: workTypeSteps,
    };

    let tree;
    await act(async () => {
      tree = renderer.create(<ServiceStepScreen />);
    });

    expect(screenText(tree)).not.toContain('Service charge');
    act(() => tree.unmount());
  });

  it('does not show the service charge on later form steps', async () => {
    mockDraft = {
      categoryId: 'electrician',
      categoryName: 'Electrical',
      categoryCode: 'electrician',
      priorityLevel: 'standard',
      trail: [
        {
          type: 'choice',
          stepId: 'work-type',
          optionId: 'wire-fix',
          optionName: 'Wire fix',
        },
        {
          type: 'form',
          stepId: 'details',
          stepTitle: 'Step 2 — Details',
        },
      ],
      answers: {},
      steps: workTypeSteps,
    };

    let tree;
    await act(async () => {
      tree = renderer.create(<ServiceStepScreen />);
    });

    expect(screenText(tree)).not.toContain('Service charge');
    act(() => tree.unmount());
  });

  it('does not show the service charge until a priority is selected', async () => {
    mockDraft = {
      categoryId: 'electrician',
      categoryName: 'Electrical',
      categoryCode: 'electrician',
      priorityLevel: '',
      trail: completedTrail,
      answers: {},
      steps: workTypeSteps,
    };

    let tree;
    await act(async () => {
      tree = renderer.create(<ServiceStepScreen />);
    });

    const text = screenText(tree);
    expect(text).toContain('WHICH SITE?');
    expect(text).not.toContain('Service charge');
    act(() => tree.unmount());
  });

  it('shows the combined service charge at the bottom of the site step', async () => {
    mockDraft = {
      categoryId: 'electrician',
      categoryName: 'Electrical',
      categoryCode: 'electrician',
      priorityLevel: 'standard',
      trail: completedTrail,
      answers: {},
      steps: workTypeSteps,
    };

    let tree;
    await act(async () => {
      tree = renderer.create(<ServiceStepScreen />);
    });

    const text = screenText(tree);
    expect(text).toContain('WHICH SITE?');
    expect(text).toContain('Service charge');
    expect(text).toContain('₹499');
    expect(text).not.toContain('This amount is for the selected service');
    expect(text).not.toContain('Priority extra charge');
    expect(text).not.toContain('₹200');
    expect(text).not.toContain('₹150');
    act(() => tree.unmount());
  });

  it('merges company details into the charge card after priority is selected', async () => {
    mockCompany = {
      companyName: 'Example Industries',
      gstNumber: '22AAAAA0000A1Z5',
    };
    mockDraft = {
      categoryId: 'electrician',
      categoryName: 'Electrical',
      categoryCode: 'electrician',
      priorityLevel: 'standard',
      trail: completedTrail,
      answers: {},
      steps: workTypeSteps,
    };

    let tree;
    await act(async () => {
      tree = renderer.create(<ServiceStepScreen />);
    });

    const text = screenText(tree);
    expect(text).toContain('₹499');
    expect(text).toContain('Service charge');
    expect(text).toContain('Example Industries');
    expect(text).toContain('GSTIN: 22AAAAA0000A1Z5');
    expect(text).not.toContain('COMPANY DETAILS');
    act(() => tree.unmount());
  });

  it('updates the site-step total when priority changes', async () => {
    mockDraft = {
      categoryId: 'electrician',
      categoryName: 'Electrical',
      categoryCode: 'electrician',
      priorityLevel: 'critical',
      priorityOffer: 200,
      trail: completedTrail,
      answers: {},
      steps: workTypeSteps,
    };

    let tree;
    await act(async () => {
      tree = renderer.create(<ServiceStepScreen />);
    });

    const text = screenText(tree);
    expect(text).toContain('Service charge');
    expect(text).toContain('₹699');
    expect(text).not.toContain('Priority extra charge');
    act(() => tree.unmount());
  });

  it('does not show a charge card when the work type is Other', async () => {
    mockDraft = {
      categoryId: 'electrician',
      categoryName: 'Electrical',
      categoryCode: 'electrician',
      priorityLevel: 'standard',
      trail: [
        {
          type: 'choice',
          stepId: 'work-type',
          optionId: 'other',
          optionName: 'Other',
        },
        {
          type: 'form',
          stepId: 'details',
          stepTitle: 'Step 2 — Details',
        },
        {
          type: 'choice',
          stepId: 'follow-up',
          optionId: 'next',
          optionName: 'Next option',
        },
      ],
      answers: {},
      steps: workTypeSteps,
    };

    let tree;
    await act(async () => {
      tree = renderer.create(<ServiceStepScreen />);
    });

    expect(screenText(tree)).not.toContain('Service charge');
    act(() => tree.unmount());
  });
});
