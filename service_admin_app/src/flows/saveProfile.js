export async function saveProfileAndRefresh({ saveProfile, refreshAccount, applyAccount }) {
  const saved = await saveProfile();
  if (saved && saved.user && applyAccount) applyAccount(saved);

  try {
    return await refreshAccount();
  } catch (error) {
    if (!saved || !saved.user) throw error;
    if (error && typeof error === 'object') error.profileWasSaved = true;
    return saved;
  }
}
