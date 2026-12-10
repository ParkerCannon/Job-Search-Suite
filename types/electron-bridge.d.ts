export {};

declare global {
  interface Window {
    jobSearchSuite?: {
      /** Present only in the packaged Electron app. */
      canDiscoverCareers?: boolean;
      /** Ask the Electron main process to scan a company site. */
      discoverCareers?: (url: string) => Promise<unknown>;
    };
  }
}
