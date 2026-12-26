const NAME_CHARACTERS = /^[\p{L}\p{M}\s.'’-]*$/u;

export const sanitizeNameInput = (value: string) => value.replace(/[^\p{L}\p{M}\s.'’-]/gu, '');

export const isNameCharactersValid = (value: string) => NAME_CHARACTERS.test(value);

export const normalizedName = (value: string) => value.trim().replace(/\s+/g, ' ').toLowerCase();

export const splitPersonName = (value: string) => {
  const [firstName = '', ...remainingNames] = value.trim().split(/\s+/).filter(Boolean);
  const lastName = remainingNames.length ? remainingNames.pop() || '' : '';
  return {
    firstName,
    middleName: remainingNames.join(' '),
    lastName,
  };
};

export const getPersonNameError = (value: string, emptyMessage: string, invalidMessage: string) => {
  if (!value.trim()) return emptyMessage;
  if (!isNameCharactersValid(value.trim())) return invalidMessage;
  if (value.trim().length < 2) return invalidMessage;
  return undefined;
};

export const getContactNameError = (contactName: string, profileName: string) => {
  if (!contactName.trim()) return 'Enter the emergency contact person\'s name.';
  if (!isNameCharactersValid(contactName.trim())) return 'Use letters only. Do not type a phone number here.';
  if (contactName.trim().length < 2) return 'Enter a valid emergency contact name.';
  if (normalizedName(contactName) === normalizedName(profileName)) {
    return 'Emergency contact name must be different from your profile name.';
  }
  return undefined;
};
