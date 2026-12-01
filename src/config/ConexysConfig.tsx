/**
 * @fileoverview
 * @description Provides configuration context and utilities for the Conexys application.
 * @module config/ConexysConfig
 * @author Braulio Rodriguez <brauliorg@gmail.com>
 * @version 0.3.0
 */

import React, { createContext, useContext, type ReactNode } from 'react';

export interface ConexysConfig {
  enableLogs: boolean;
  enableLogsError: boolean;
  enableLogsWarning: boolean;
  enableLogsInfo: boolean;
  enableLogsData: boolean;
  enableLogsDebug: boolean;
  developmentMode: boolean;
  apiUrl?: string;
}

/**
 * Apps that do not mount ConexysConfigProvider (the plugin frontends and the
 * public home) still consume shared elements that call `useConexysConfig()`.
 * Fall back to the runtime flag injected by the backend (NODE_ENV=development)
 * so those logs behave like the admin's.
 */
const runtimeLogsEnabled =
  typeof window !== 'undefined' &&
  (window as unknown as { __CONEXYS_RUNTIME__?: { logs?: boolean } })
    .__CONEXYS_RUNTIME__?.logs === true;

const defaultConfig: ConexysConfig = {
  enableLogs: runtimeLogsEnabled,
  enableLogsError: runtimeLogsEnabled,
  enableLogsWarning: runtimeLogsEnabled,
  enableLogsInfo: runtimeLogsEnabled,
  enableLogsData: runtimeLogsEnabled,
  enableLogsDebug: runtimeLogsEnabled,
  developmentMode: false,
};

export const ConexysConfigContext = createContext<ConexysConfig>(defaultConfig);

interface ConexysConfigProviderProps {
  children: ReactNode;
  config?: Partial<ConexysConfig>;
}

export const ConexysConfigProvider: React.FC<ConexysConfigProviderProps> = ({
  children,
  config = {},
}) => {
  const mergedConfig: ConexysConfig = { ...defaultConfig, ...config };

  return (
    <ConexysConfigContext.Provider value={mergedConfig}>
      {children}
    </ConexysConfigContext.Provider>
  );
};

export const useConexysConfig = (): ConexysConfig => {
  return useContext(ConexysConfigContext);
};

// Helper to check development mode
export const isDevelopmentMode = (config: ConexysConfig): boolean => {
  return config.developmentMode;
};
