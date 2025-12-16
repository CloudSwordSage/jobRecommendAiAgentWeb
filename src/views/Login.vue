<template>
  <div class="auth-page">
    <div class="auth-card">
      <div class="auth-header">
        <h2>岗位推荐聊天机器人</h2>
        <p>欢迎回来</p>
      </div>

      <div class="auth-tabs">
        <button :class="{ active: isLogin }" @click="isLogin = true">登录</button>
        <button :class="{ active: !isLogin }" @click="isLogin = false">注册</button>
      </div>

      <div class="auth-form" v-if="isLogin">
        <div class="form-group">
          <label>用户名</label>
          <input v-model="loginForm.username" type="text" placeholder="请输入用户名" />
        </div>
        <div class="form-group">
          <label>密码</label>
          <input v-model="loginForm.password" type="password" placeholder="请输入密码" />
        </div>
        <div class="form-group captcha-group">
          <div class="input-wrapper">
            <label>验证码</label>
            <input v-model="loginForm.image_code" type="text" placeholder="验证码" />
          </div>
          <img :src="captchaImage" @click="refreshCaptcha" class="captcha-img" alt="Captcha" />
        </div>
        <button class="submit-btn" @click="handleLogin" :disabled="loading">
          {{ loading ? '登录中...' : '登录' }}
        </button>
      </div>

      <div class="auth-form" v-else>
        <div class="form-group">
          <label>邮箱</label>
          <div class="email-group">
            <input v-model="registerForm.email" type="email" placeholder="请输入邮箱" />
            <button class="verify-btn" @click="sendVerifyCode" :disabled="verifyCooldown > 0">
              {{ verifyCooldown > 0 ? `${verifyCooldown}s` : '获取验证码' }}
            </button>
          </div>
        </div>
        <div class="form-group">
          <label>邮箱验证码</label>
          <input v-model="registerForm.verify_code" type="text" placeholder="请输入邮箱验证码" />
        </div>
        <div class="form-group">
          <label>用户名</label>
          <input v-model="registerForm.username" type="text" placeholder="请设置用户名" />
        </div>
        <div class="form-group">
          <label>显示名称</label>
          <input v-model="registerForm.display_name" type="text" placeholder="请输入显示名称" />
        </div>
        <div class="form-group">
          <label>密码</label>
          <input v-model="registerForm.password" type="password" placeholder="请设置密码" />
        </div>
        <div class="form-group captcha-group">
          <div class="input-wrapper">
            <label>验证码</label>
            <input v-model="registerForm.image_code" type="text" placeholder="验证码" />
          </div>
          <img :src="captchaImage" @click="refreshCaptcha" class="captcha-img" alt="Captcha" />
        </div>
        <button class="submit-btn" @click="handleRegister" :disabled="loading">
          {{ loading ? '注册中...' : '注册' }}
        </button>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
defineOptions({
  name: 'LoginPage',
})
import { ref, reactive, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { useAuthStore } from '../stores/auth'
import service from '../utils/request'
import { encrypt, decrypt } from '../utils/crypto'

const router = useRouter()
const authStore = useAuthStore()

const isLogin = ref(true)
const loading = ref(false)
const captchaImage = ref('')
const verifyCooldown = ref(0)

const loginForm = reactive({
  username: '',
  password: '',
  image_code: '',
})

const registerForm = reactive({
  email: '',
  verify_code: '',
  username: '',
  display_name: '',
  password: '',
  image_code: '',
})

// Initialize
onMounted(async () => {
  await authStore.initSession()
  await refreshCaptcha()
})

async function refreshCaptcha() {
  try {
    const res = await service.get('/api/auth/image_code')
    captchaImage.value = res.data.image
  } catch (e) {
    console.error('Failed to get captcha', e)
  }
}

async function exchangeKeys() {
  if (!authStore.clientPublicKey) {
    await authStore.initSession()
  }

  // We send our public key
  const pem = authStore.clientPublicKey
  if (!pem) {
    throw new Error('Failed to generate client keys')
  }

  const base64Pem = btoa(pem)

  const res = await service.post('/api/auth/public_key', {
    public_key: base64Pem,
  })

  if (res.data.public_key) {
    authStore.setServerPublicKey(res.data.public_key)
  } else {
    throw new Error('Server did not return a public key')
  }
}

async function sendVerifyCode() {
  if (!registerForm.email) return alert('请输入邮箱')
  try {
    await service.get('/api/auth/verify_code', { params: { email: registerForm.email } })
    alert('验证码已发送！')
    verifyCooldown.value = 60
    const interval = setInterval(() => {
      verifyCooldown.value--
      if (verifyCooldown.value <= 0) clearInterval(interval)
    }, 1000)
  } catch (e) {
    alert('发送验证码失败')
    console.error('Failed to send verify code', e)
  }
}

// Define error type for catch blocks
interface ApiError {
  response?: {
    data?: {
      detail?: string
    }
  }
  message: string
}

async function handleLogin() {
  if (!loginForm.username || !loginForm.password || !loginForm.image_code) {
    return alert('请填写所有字段')
  }

  loading.value = true
  try {
    await exchangeKeys() // Ensure we have server key

    const serverKey = authStore.serverPublicKey
    if (!serverKey) throw new Error('未获取到服务器密钥')

    const payload = {
      username: encrypt(loginForm.username, serverKey),
      password: encrypt(loginForm.password, serverKey),
      image_code: encrypt(loginForm.image_code, serverKey),
    }

    // Check if encryption failed
    if (!payload.username || !payload.password || !payload.image_code) {
      throw new Error('加密失败')
    }

    const res = await service.post('/api/auth/login', payload)

    // Response has uid (encrypted), access_token, refresh_token
    const { access_token, refresh_token } = res.data

    authStore.setTokens(access_token, refresh_token)

    // We might want to fetch user info immediately
    await fetchUserInfo()

    router.push('/chat')
  } catch (e: unknown) {
    const err = e as ApiError
    alert('登录失败：' + (err.response?.data?.detail || err.message))
    refreshCaptcha()
  } finally {
    loading.value = false
  }
}

async function handleRegister() {
  // Validate form
  if (
    !registerForm.email ||
    !registerForm.username ||
    !registerForm.password ||
    !registerForm.verify_code ||
    !registerForm.image_code
  ) {
    return alert('请填写所有字段')
  }

  loading.value = true
  try {
    await exchangeKeys()
    const serverKey = authStore.serverPublicKey

    const payload = {
      email: encrypt(registerForm.email, serverKey),
      username: encrypt(registerForm.username, serverKey),
      display_name: encrypt(registerForm.display_name || registerForm.username, serverKey),
      password: encrypt(registerForm.password, serverKey),
      image_code: encrypt(registerForm.image_code, serverKey),
      verify_code: encrypt(registerForm.verify_code, serverKey),
    }

    await service.post('/api/auth/register', payload)
    alert('注册成功！请登录。')
    isLogin.value = true
    refreshCaptcha()
  } catch (e: unknown) {
    const err = e as ApiError
    alert('注册失败：' + (err.response?.data?.detail || err.message))
    refreshCaptcha()
  } finally {
    loading.value = false
  }
}

async function fetchUserInfo() {
  try {
    const res = await service.get('/api/auth/me')
    // Decrypt fields
    const user = {
      uid: decrypt(res.data.uid, authStore.clientPrivateKey),
      username: decrypt(res.data.username, authStore.clientPrivateKey),
      display_name: decrypt(res.data.display_name, authStore.clientPrivateKey),
      email: decrypt(res.data.email, authStore.clientPrivateKey),
    }
    // We need to cast user to any or define the type,
    // but authStore.setUser expects UserInfo interface we just defined.
    // decrypt returns string | false. We assume it's string here.
    const safeUser = {
      uid: user.uid || '',
      username: user.username || '',
      display_name: user.display_name || '',
      email: user.email || '',
    }
    authStore.setUser(safeUser)
  } catch (e) {
    console.error('Failed to fetch user info', e)
  }
}
</script>

<style scoped>
.auth-page {
  display: flex;
  justify-content: center;
  align-items: center;
  min-height: 100vh;
  background-color: #f0f2f5;
  font-family:
    -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif;
}

.auth-card {
  background: white;
  padding: 2rem;
  border-radius: 12px;
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.1);
  width: 100%;
  max-width: 400px;
}

.auth-header {
  text-align: center;
  margin-bottom: 2rem;
}

.auth-header h2 {
  margin: 0;
  color: #333;
}

.auth-header p {
  color: #666;
  margin-top: 0.5rem;
}

.auth-tabs {
  display: flex;
  margin-bottom: 1.5rem;
  border-bottom: 1px solid #eee;
}

.auth-tabs button {
  flex: 1;
  padding: 0.75rem;
  background: none;
  border: none;
  border-bottom: 2px solid transparent;
  cursor: pointer;
  font-weight: 500;
  color: #666;
  transition: all 0.3s;
}

.auth-tabs button.active {
  color: #1890ff;
  border-bottom-color: #1890ff;
}

.form-group {
  margin-bottom: 1rem;
}

.form-group label {
  display: block;
  margin-bottom: 0.5rem;
  font-size: 0.9rem;
  color: #333;
}

.form-group input {
  width: 100%;
  padding: 0.75rem;
  border: 1px solid #d9d9d9;
  border-radius: 6px;
  font-size: 1rem;
  transition: border-color 0.3s;
  box-sizing: border-box; /* Fix input overflow */
}

.form-group input:focus {
  border-color: #1890ff;
  outline: none;
}

.captcha-group {
  display: flex;
  gap: 1rem;
  align-items: flex-end;
}

.captcha-group .input-wrapper {
  flex: 1;
}

.captcha-img {
  height: 42px;
  cursor: pointer;
  border-radius: 4px;
  border: 1px solid #eee;
}

.email-group {
  display: flex;
  gap: 0.5rem;
}

.verify-btn {
  padding: 0 1rem;
  white-space: nowrap;
  background: #f0f2f5;
  border: 1px solid #d9d9d9;
  border-radius: 6px;
  cursor: pointer;
}

.submit-btn {
  width: 100%;
  padding: 0.75rem;
  background: #1890ff;
  color: white;
  border: none;
  border-radius: 6px;
  font-size: 1rem;
  font-weight: 500;
  cursor: pointer;
  transition: background 0.3s;
  margin-top: 1rem;
}

.submit-btn:disabled {
  background: #bae7ff;
  cursor: not-allowed;
}

.submit-btn:hover:not(:disabled) {
  background: #40a9ff;
}
</style>
