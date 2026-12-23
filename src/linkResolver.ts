export const linkResolver = ({ uid }: { uid?: string | null }) => (uid === 'index' ? '/' : `/${uid}`);
