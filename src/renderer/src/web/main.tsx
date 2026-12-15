import '../assets/main.css'
import './web-touch-input.css'

import { Suspense, useMemo, useState } from 'react'
import { lazyWithRetry as lazy } from '@/lib/lazy-with-retry'
import ReactDOM from 'react-dom/client'
import { useTranslation } from 'react-i18next'
import WebConnect from './WebConnect'
import { RecoverableRenderErrorBoundary } from '../components/error-boundaries/RecoverableRenderErrorBoundary'
import {
  clearPairingInputFromAddressBar,
  decideWebPairingStartup,
  readPairingInputFromLocation
} from './web-pairing'
import {
  createStoredWebRuntimeEnvironment,
  DEFAULT_WEB_RUNTIME_ENVIRONMENT_NAME,
  readStoredWebRuntimeEnvironment
} from './web-runtime-environment'
import {
  addStoredWebRuntimeEnvironment,
  ensureActiveWebRuntimeEnvironment,
  findStoredWebRuntimeEnvironmentForOffer
} from './web-runtime-peer-environments'
import { distinctHostName } from './web-paired-hosts'
import { installWebPreloadApi } from './web-preload-api'
import { initWebDeviceKeySupport } from './web-device-key-support'
import { rememberWebPairingOffer } from './web-home-screen-pairing'
import { captureWebInstallPrompt } from './web-install-prompt'
import { WebPairingSecurityNotice } from './WebPairingSecurityNotice'
import { I18nProvider } from '../i18n/I18nProvider'
import { translate } from '../i18n/i18n'
import { installOsFileDropCancellationGuard } from '../lib/os-file-drop-cancellation-guard'
import { installAppKeyboardRouter } from '../lib/app-keyboard-router'
import { PRODUCT_NAME } from '../../../shared/product-brand'

const disposeOsFileDropGuard = installOsFileDropCancellationGuard()
import.meta.hot?.dispose(disposeOsFileDropGuard)
installAppKeyboardRouter()
captureWebInstallPrompt()
const App = lazy(() => import('../App'))

function WebRoot(): React.JSX.Element {
  const initialPairingInput = useMemo(() => readPairingInputFromLocation(window.location), [])
  // Why: current runtime links carry scope metadata. Runtime-scope offers keep
  // the instant save path; mobile/legacy-unknown offers must be shown/probed.
  const startupDecision = useMemo(() => {
    // Why first: a forgotten or revoked active server leaves the next paired one to take over.
    ensureActiveWebRuntimeEnvironment()
    const decision = decideWebPairingStartup({
      initialPairingInput,
      hasStoredEnvironment: readStoredWebRuntimeEnvironment() !== null
    })
    if (
      decision.kind === 'auto-save-runtime-offer' ||
      (decision.kind === 'show-connect' && decision.initialPairingInput !== null)
    ) {
      clearPairingInputFromAddressBar()
    }
    return decision
  }, [initialPairingInput])
  const [hasEnvironment, setHasEnvironment] = useState(() => {
    if (startupDecision.kind === 'auto-save-runtime-offer') {
      rememberWebPairingOffer(startupDecision.offer)
      // Why add: a link for another server joins the paired ones; the same server is re-paired.
      addStoredWebRuntimeEnvironment(
        createStoredWebRuntimeEnvironment({
          name: distinctHostName(
            findStoredWebRuntimeEnvironmentForOffer(startupDecision.offer)?.name ??
              DEFAULT_WEB_RUNTIME_ENVIRONMENT_NAME,
            findStoredWebRuntimeEnvironmentForOffer(startupDecision.offer)?.id ?? null
          ),
          offer: startupDecision.offer,
          previousEnvironment: findStoredWebRuntimeEnvironmentForOffer(startupDecision.offer)
        })
      )
      return true
    }
    return startupDecision.kind === 'use-stored-environment'
  })

  if (!hasEnvironment) {
    return (
      <WebConnect
        initialPairingInput={
          startupDecision.kind === 'show-connect' ? startupDecision.initialPairingInput : null
        }
        onConnected={() => setHasEnvironment(true)}
      />
    )
  }

  installWebPreloadApi()
  return (
    <>
      <Suspense fallback={<div className="min-h-dvh bg-background" />}>
        <App />
      </Suspense>
      <WebPairingSecurityNotice />
    </>
  )
}

function WebRootBoundary(): React.JSX.Element {
  useTranslation()
  return (
    <RecoverableRenderErrorBoundary
      boundaryId="web.root"
      surface="web-root"
      title={translate('app.recoverableError.webTitle', 'Aster web hit a renderer error.')}
      description={translate(
        'app.recoverableError.webDescription',
        'Retry the web client or reconnect to the paired runtime.'
      )}
    >
      <WebRoot />
    </RecoverableRenderErrorBoundary>
  )
}

document.title = `${PRODUCT_NAME} Web`
// Why before render: the phone-only styles in web-touch-input.css key off it, dialogs included.
document.documentElement.classList.add('web-client')

// Why await: where a new pairing may be stored depends on what this browser can keep secret.
void initWebDeviceKeySupport()
  .catch((error: unknown) => console.warn('[web] Device key probe failed', error))
  .finally(() => {
    ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
      <I18nProvider>
        <WebRootBoundary />
      </I18nProvider>
    )
  })

// Why: the web client is its own entry point and hosts terminals too, so it has
// to start the deferred WebGL addon load itself (see main.tsx). Dynamic because
// this entry deliberately keeps the whole App graph — pane manager included —
// out of its own startup chunk.
void import('../lib/pane-manager/pane-webgl-renderer').then((module) =>
  module.primeTerminalWebglAddon()
)
