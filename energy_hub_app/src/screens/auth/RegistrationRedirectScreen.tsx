import React, { useEffect } from 'react';

interface RegistrationRedirectScreenProps {
  navigation: any;
}

export const RegistrationRedirectScreen: React.FC<RegistrationRedirectScreenProps> = ({ navigation }) => {
  useEffect(() => {
    navigation.replace('Home');
  }, [navigation]);
  return null;
};
