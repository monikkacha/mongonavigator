import { useEffect } from 'react';

const APP_NAME = 'MongoNavigator';

/**
 * Drives `document.title` to `title`, or to the app name when `title` is
 * empty/null. Callers compose the full title themselves — no app-name
 * suffix is appended, since explorer titles like `ecommerce/orders` read
 * cleaner without trailing brand chrome.
 */
export function useDocumentTitle(title?: string | null) {
  useEffect(() => {
    document.title = title || APP_NAME;
  }, [title]);
}
