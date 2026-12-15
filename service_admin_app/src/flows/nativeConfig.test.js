import fs from 'fs';
import path from 'path';
import appConfig from '../../app.json';

describe('native app configuration', () => {
  it('references an existing app icon asset', () => {
    const iconPath = path.resolve(__dirname, '../..', appConfig.expo.icon);
    expect(fs.existsSync(iconPath)).toBe(true);
  });
});
