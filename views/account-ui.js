// Progressive UI only. No credentials leave a standard same-origin form;
// validation, issuance, cooldown and session changes are server decisions.
;(() => {
  'use strict'
  // Only a server-confirmed logout or password change can set this marker.
  // The shell also re-checks on focus when BroadcastChannel is unavailable.
  if (document.body.hasAttribute('data-lock-workspace')) {
    try {
      const channel = new BroadcastChannel('scrollink:workspace-lock:v1')
      channel.postMessage('lock')
      channel.close()
    } catch { /* no cross-tab notification here */ }
  }
  const all = selector => Array.from(document.querySelectorAll(selector))
  const connection = document.getElementById('connection')
  const progress = document.getElementById('action-status')
  const localTrial = document.body.hasAttribute('data-trial')
  function updateConnection(signal = '') {
    // Being offline is only a hint. Let the browser attempt a regular POST;
    // in particular a local trial never needs a network connection.
    if (!connection) return
    const offline = !localTrial && typeof navigator !== 'undefined' && navigator.onLine === false
    connection.textContent = offline ? '浏览器处于离线状态。请保留本页，恢复连接后重试。' : signal
    connection.hidden = !connection.textContent
  }
  window.addEventListener('offline', () => updateConnection())
  window.addEventListener('online', () => updateConnection())
  updateConnection()

  const sample = document.getElementById('fill-example')
  const email = document.getElementById('email')
  if (localTrial && sample && email && !email.disabled) {
    sample.hidden = false
    sample.addEventListener('click', () => {
      email.value = sample.dataset.example
      email.focus()
      email.dispatchEvent(new Event('input', { bubbles: true }))
    })
  }
  // Count Unicode code points, as on the server. Native minlength counts
  // surrogate pairs twice. Let the server handle every no-script submission.
  for (const field of all('input[data-new-password]')) {
    const validate = () => {
      const length = Array.from(field.value.normalize('NFC')).length
      field.setCustomValidity(!length || (length >= 15 && length <= 128) ? '' : '请使用 15 至 128 个字符。')
    }
    field.addEventListener('input', e => { if (!e.isComposing) validate() })
    field.addEventListener('compositionend', validate)
    field.addEventListener('change', validate)
  }
  const reveals = []
  for (const toggle of all('button.reveal')) {
    const field = document.getElementById(toggle.getAttribute('aria-controls'))
    if (!field || field.type !== 'password') continue
    function show(on) {
      field.type = on ? 'text' : 'password'
      const verb = on ? '隐藏' : '显示'
      toggle.textContent = verb
      toggle.setAttribute('aria-label', verb + toggle.dataset.field)
    }
    toggle.addEventListener('click', () => show(field.type === 'password'))
    toggle.hidden = false
    reveals.push(() => show(false))
  }
  const conceal = () => reveals.forEach(hide => hide())
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) conceal()
  })
  window.addEventListener('pagehide', conceal)

  const code = document.getElementById('code')
  if (code) {
    function normalize() {
      // Accept pasted groups and full-width digits, but never round,
      // trim a seventh digit, auto-submit, or inspect clipboard contents.
      const formatted = code.value.replace(/[０-９]/g, d => String(d.charCodeAt(0) - 65296))
        .replace(/[\s\u200b\u2010\u2011\u2013-]/g, '')
      if (formatted !== code.value && /^[0-9]+$/.test(formatted)) code.value = formatted
    }
    code.addEventListener('input', e => { if (!e.isComposing) normalize() })
    code.addEventListener('compositionend', normalize)
  }

  let countdown = () => {}
  const again = document.querySelector('[data-resend]')
  if (again) {
    const label = again.textContent
    const notice = document.querySelector('[data-ready]')
    const seconds = Number(again.dataset.resend)
    const end = Date.now() + seconds * 1000
    let timer
    countdown = () => {
      clearTimeout(timer)
      if (again.form?.hasAttribute('data-busy')) return
      const left = Math.max(0, Math.ceil((end - Date.now()) / 1000))
      again.disabled = left > 0
      const wait = left > 90 ? Math.ceil(left / 60) + ' 分钟' : left + ' 秒'
      again.textContent = left ? wait + '后可重新发送' : label
      if (left) timer = setTimeout(countdown, 1000)
      else if (notice && seconds) notice.textContent = '现在可以重新发送验证码。'
    }
    countdown()
  }

  let busy = null
  function release() {
    if (!busy) return
    const { form, button, label, timer } = busy
    clearTimeout(timer)
    busy = null
    if (progress) progress.textContent = ''
    form.removeAttribute('data-busy')
    form.removeAttribute('aria-busy')
    if (button) {
      button.textContent = label
      button.disabled = false
    }
  }
  for (const form of all('form')) {
    form.addEventListener('submit', event => {
      if (event.defaultPrevented) return
      if (busy || event.submitter?.disabled) {
        event.preventDefault()
        return
      }
      conceal()
      updateConnection()
      const button = event.submitter || Array.from(form.elements).find(control => control.type === 'submit')
      form.setAttribute('aria-busy', 'true')
      form.setAttribute('data-busy', '')
      busy = { form, button, label: button?.textContent,
        timer: setTimeout(() => {
          release()
          countdown()
          updateConnection('等待响应超时。请核对操作结果后再试。')
        }, 20000) }
      if (button) {
        button.textContent = button.dataset.pending || '请稍候…'
        if (progress) progress.textContent = button.textContent
        button.disabled = true
      }
    })
  }
  window.addEventListener('pageshow', () => {
    release()
    countdown()
    updateConnection()
  })
})()
