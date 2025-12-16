<template>
  <div class="chat-layout">
    <div class="sidebar">
      <div class="sidebar-header">
        <button class="new-chat-btn" @click="createSession">+ 新对话</button>
      </div>
      <div class="session-list" ref="sessionListContainer" @scroll="handleSessionScroll">
        <div
          v-for="session in sessions"
          :key="session.id"
          class="session-item"
          :class="{ active: currentSessionId === session.id }"
          @click="selectSession(session.id)"
        >
          <span class="session-title">{{ session.title || '新对话' }}</span>
        </div>
        <div v-if="isLoadingSessions" class="loading-sessions">加载中...</div>
      </div>
      <div class="user-profile">
        <div class="user-info" v-if="authStore.userInfo">
          {{ authStore.userInfo.display_name }}
        </div>
        <button class="logout-btn" @click="handleLogout">退出登录</button>
      </div>
    </div>

    <div class="chat-main">
      <div class="chat-header" v-if="currentSessionId">
        <h3>{{ currentSessionTitle }}</h3>
      </div>

      <div class="messages-container" ref="messagesContainer" @scroll="handleScroll">
        <div v-if="isLoadingMore" class="loading-history">加载历史记录...</div>
        <div v-if="!currentSessionId" class="empty-state">选择或创建一个对话开始。</div>
        <div
          v-for="msg in messages"
          :key="msg._id || msg.tempId"
          class="message-wrapper"
          :class="msg.role"
        >
          <div class="message-bubble">
            <div v-if="msg.tool_status" class="tool-status">
              <i class="loading-icon"></i> {{ msg.tool_status }}
            </div>
            <div
              v-if="msg.role === 'assistant'"
              class="message-content markdown-body"
              v-html="renderMarkdown(msg.content)"
            ></div>
            <div v-else class="message-content">{{ msg.content }}</div>
          </div>
        </div>
      </div>

      <div class="input-area" v-if="currentSessionId">
        <div class="input-wrapper">
          <textarea
            v-model="inputMessage"
            @keydown.enter.prevent="sendMessage"
            placeholder="输入消息..."
            rows="1"
            ref="textarea"
          ></textarea>
          <button @click="sendMessage" :disabled="!inputMessage.trim() || isTyping">发送</button>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
defineOptions({
  name: 'ChatPage',
})
import { ref, onMounted, nextTick, computed, reactive } from 'vue'
import { useRouter } from 'vue-router'
import { useAuthStore } from '../stores/auth'
import service from '../utils/request'
import { marked } from 'marked'
import katex from 'katex'
import 'katex/dist/katex.min.css'

const router = useRouter()
const authStore = useAuthStore()

interface Session {
  id: string
  title: string
  create_time: number
}

interface Message {
  _id?: string
  tempId?: string
  role: 'user' | 'assistant' | 'tool'
  content: string
  tool_status?: string
  tool_name?: string
}

const sessions = ref<Session[]>([])
const currentSessionId = ref('')
const messages = ref<Message[]>([])
const inputMessage = ref('')
const isTyping = ref(false)
const messagesContainer = ref<HTMLElement | null>(null)
const isLoadingMore = ref(false)
const hasMoreMessages = ref(true)

// Session pagination
const sessionPage = ref(1)
const hasMoreSessions = ref(true)
const isLoadingSessions = ref(false)
const sessionListContainer = ref<HTMLElement | null>(null)

const currentSessionTitle = computed(() => {
  const s = sessions.value.find((s) => s.id === currentSessionId.value)
  return s ? s.title : '对话'
})

// Configure marked
marked.use({})

function renderMarkdown(content: string) {
  if (!content) return ''

  // First render markdown
  const rawHtml = marked.parse(content) as string

  // Then process latex: \[ ... \] -> katex
  // Regex to find \[ ... \]
  const latexHtml = rawHtml
    .replace(/\\\[([\s\S]*?)\\\]/g, (match: string, formula: string) => {
      try {
        return katex.renderToString(formula, { displayMode: true })
      } catch (e) {
        console.error('Katex 渲染错误：', e)
        return match
      }
    })
    .replace(/\\\(([\s\S]*?)\\\)/g, (match: string, formula: string) => {
      try {
        return katex.renderToString(formula, { displayMode: false })
      } catch (e) {
        console.error('Katex 渲染错误：', e)
        return match
      }
    })

  return latexHtml
}

// Handle scroll for infinite loading
function handleScroll() {
  if (!messagesContainer.value) return
  if (
    messagesContainer.value.scrollTop === 0 &&
    hasMoreMessages.value &&
    !isLoadingMore.value &&
    messages.value.length > 0
  ) {
    loadMoreHistory()
  }
}

async function loadMoreHistory() {
  if (!currentSessionId.value || isLoadingMore.value) return

  isLoadingMore.value = true
  const oldestMsg = messages.value[0]
  if (!oldestMsg || !oldestMsg._id) {
    isLoadingMore.value = false
    return
  }

  // Save current scroll height to maintain position
  const container = messagesContainer.value
  const oldScrollHeight = container ? container.scrollHeight : 0

  try {
    const res = await service.get('/api/session/history', {
      params: {
        page_size: 20, // Load more for better UX
        oldest_id: oldestMsg._id,
      },
    })

    const newMessages = res.data.messages
    if (newMessages.length > 0) {
      // Prepend messages
      messages.value = [...newMessages, ...messages.value]

      // Restore scroll position
      nextTick(() => {
        if (container) {
          const newScrollHeight = container.scrollHeight
          container.scrollTop = newScrollHeight - oldScrollHeight
        }
      })
    } else {
      hasMoreMessages.value = false
    }
  } catch (e) {
    console.error('Failed to load more history', e)
  } finally {
    isLoadingMore.value = false
  }
}

onMounted(async () => {
  if (!authStore.userInfo) {
    try {
      // Fetch user info if missing
    } catch (e) {
      console.error('Failed to fetch user info', e)
    }
  }
  await loadSessions(true)
})

async function loadSessions(reset = false) {
  if (isLoadingSessions.value) return
  if (reset) {
    sessionPage.value = 1
    sessions.value = []
    hasMoreSessions.value = true
  }
  if (!hasMoreSessions.value) return

  isLoadingSessions.value = true
  try {
    const res = await service.get('/api/session/list', {
      params: {
        page: sessionPage.value,
        page_size: 30, // Ensure scrollbar appears
      },
    })

    const newSessions = res.data.sessions

    // Sort by create_time desc
    newSessions.sort((a: Session, b: Session) => b.create_time - a.create_time)

    if (newSessions.length < 30) {
      hasMoreSessions.value = false
    }

    if (reset) {
      sessions.value = newSessions
    } else {
      sessions.value = [...sessions.value, ...newSessions]
    }

    sessionPage.value++
  } catch (e) {
    console.error('Failed to load sessions', e)
  } finally {
    isLoadingSessions.value = false
  }
}

function handleSessionScroll() {
  const el = sessionListContainer.value
  if (!el) return

  // Load more when scrolled to bottom
  if (el.scrollHeight - el.scrollTop - el.clientHeight < 50) {
    loadSessions()
  }
}

async function createSession() {
  try {
    const res = await service.get('/api/session/create')
    const newSession = {
      id: res.data.session_id,
      title: res.data.session_name,
      create_time: Math.floor(Date.now() / 1000),
    }
    sessions.value.unshift(newSession)
    selectSession(newSession.id)
  } catch (e) {
    console.error('Failed to create session', e)
    alert('创建会话失败')
  }
}

async function selectSession(id: string) {
  if (currentSessionId.value === id) return
  currentSessionId.value = id
  messages.value = []
  hasMoreMessages.value = true // Reset flag
  await loadHistory(id)
}

async function updateSessionTitle(sessionId: string) {
  try {
    const res = await service.get('/api/session/title', { params: { session_id: sessionId } })
    const session = sessions.value.find((s) => s.id === sessionId)
    if (session) {
      session.title = res.data.title
    }
  } catch (e) {
    console.error('Failed to update session title', e)
  }
}

async function loadHistory(id: string) {
  try {
    // So before loading history, we must PRELOAD.
    await service.post('/api/session/preload', null, { params: { session_id: id } })

    // NOW fetch history
    const historyRes = await service.get('/api/session/history', {
      params: { page_size: 20 },
    })
    // Backend returns history from Old to New. Do not reverse.
    messages.value = historyRes.data.messages
    scrollToBottom()
  } catch (e) {
    console.error('Failed to load history', e)
  }
}

async function sendMessage() {
  if (!inputMessage.value.trim() || isTyping.value) return

  const text = inputMessage.value.trim()
  inputMessage.value = ''

  // Add user message
  messages.value.push({
    role: 'user',
    content: text,
    tempId: Date.now().toString(),
  })
  scrollToBottom()

  isTyping.value = true

  try {
    // Ensure title is up to date before chatting
    if (currentSessionId.value) {
      await updateSessionTitle(currentSessionId.value)
    }

    // POST /api/session/chat
    // Query: chat_request
    // We need to use fetch for SSE

    // We also need to ensure we are in the right session.
    // If we just created it or selected it, we preloaded it.

    const url = new URL('http://127.0.0.1:8000/api/session/chat')
    url.searchParams.append('chat_request', text)

    const response = await fetch(url.toString(), {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${authStore.accessToken}`,
        x_session_id: authStore.sessionId,
      },
    })

    if (!response.ok) {
      if (response.status === 401) {
        authStore.logout()
        router.push('/login')
        throw new Error('会话已过期')
      }

      let errorMsg = `HTTP Error ${response.status}`
      try {
        const errData = await response.json()
        if (errData.detail) errorMsg = errData.detail
      } catch {
        // fallback to status text
        if (response.statusText) errorMsg = response.statusText
      }

      alert(`聊天错误：${errorMsg}`)
      throw new Error(errorMsg)
    }

    if (!response.body) throw new Error('No body')

    const reader = response.body.getReader()
    const decoder = new TextDecoder()

    // Use reactive so updates trigger UI changes immediately
    const assistantMessage = reactive<Message>({
      role: 'assistant',
      content: '',
      tempId: 'assistant-' + Date.now(),
      tool_status: '',
    })
    messages.value.push(assistantMessage)

    let buffer = ''

    while (true) {
      const { done, value } = await reader.read()
      if (done) break

      const chunk = decoder.decode(value, { stream: true })
      buffer += chunk

      const lines = buffer.split('\n')
      // Keep the last part in buffer if it doesn't end with newline
      buffer = lines.pop() || ''

      for (const line of lines) {
        if (!line.trim()) continue

        if (line.startsWith('data: ')) {
          const dataStr = line.slice(6)
          if (dataStr.trim() === '[DONE]') continue

          try {
            const data = JSON.parse(dataStr)

            if (data.role === 'tool') {
              // Handle tool status
              if (data.status === 'runnings') {
                assistantMessage.tool_name = data.tool_name
                const toolName = data.tool_name === 'job_search_topn' ? '岗位匹配' : data.tool_name
                assistantMessage.tool_status = `正在调用工具: ${toolName}...`
              } else if (data.status === 'success') {
                // Keep success message briefly or just clear?
                // User said: "inform user it is currently calling tool".
                // Success means it's done.
                assistantMessage.tool_status = '工具调用完成，正在生成回答...'
                // Maybe we can clear it after content starts coming, or keep it.
              }
            } else if (data.content) {
              // Clear tool status when first token arrives
              if (assistantMessage.tool_status) {
                assistantMessage.tool_status = ''
              }
              assistantMessage.content += data.content
            }
            scrollToBottom()
          } catch (e) {
            console.error('JSON parse error', e)
          }
        }
      }
    }
    // Clear tool status after stream done?
    // assistantMessage.tool_status = ''
  } catch (e) {
    console.error('Chat error', e)
    messages.value.push({ role: 'assistant', content: '错误：发送消息失败。' })
  } finally {
    isTyping.value = false
    scrollToBottom()
  }
}

function scrollToBottom() {
  nextTick(() => {
    if (messagesContainer.value) {
      messagesContainer.value.scrollTop = messagesContainer.value.scrollHeight
    }
  })
}

function handleLogout() {
  authStore.logout()
  router.push('/login')
}
</script>

<style scoped>
.chat-layout {
  display: flex;
  height: 100vh;
  width: 100vw;
  background: #fff;
  font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
}

.sidebar {
  width: 260px;
  background: #f7f7f8;
  border-right: 1px solid #e5e5e5;
  display: flex;
  flex-direction: column;
  flex-shrink: 0;
}

.sidebar-header {
  padding: 1rem;
}

.new-chat-btn {
  width: 100%;
  padding: 0.75rem;
  background: white;
  border: 1px solid #d9d9d9;
  border-radius: 6px;
  cursor: pointer;
  text-align: left;
  transition: all 0.2s;
  color: #333;
}

.new-chat-btn:hover {
  background: #f0f0f0;
}

.session-list {
  flex: 1;
  overflow-y: auto;
  padding: 0.5rem;
}

.session-item {
  padding: 0.75rem;
  border-radius: 6px;
  cursor: pointer;
  color: #333;
  margin-bottom: 0.25rem;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  font-size: 0.9rem;
}

.session-item:hover {
  background: #e9e9e9;
}

.session-item.active {
  background: #e0e0e0;
}

.user-profile {
  padding: 1rem;
  border-top: 1px solid #e5e5e5;
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.user-info {
  font-size: 0.9rem;
  font-weight: 500;
  overflow: hidden;
  text-overflow: ellipsis;
  max-width: 150px;
}

.logout-btn {
  background: none;
  border: none;
  color: #666;
  cursor: pointer;
  font-size: 0.85rem;
}

.logout-btn:hover {
  text-decoration: underline;
}

.chat-main {
  flex: 1;
  display: flex;
  flex-direction: column;
  position: relative;
}

.chat-header {
  padding: 1rem;
  border-bottom: 1px solid #eee;
  text-align: center;
}

.chat-header h3 {
  margin: 0;
  font-size: 1rem;
  font-weight: 600;
}

.messages-container {
  flex: 1;
  overflow-y: auto;
  padding: 2rem;
  display: flex;
  flex-direction: column;
  gap: 1.5rem;
}

.empty-state {
  text-align: center;
  color: #999;
  margin-top: 4rem;
}

.message-wrapper {
  display: flex;
  width: 100%;
}

.message-wrapper.user {
  justify-content: flex-end;
}

.message-wrapper.assistant {
  justify-content: flex-start;
}

.message-bubble {
  max-width: 70%;
  padding: 1rem;
  border-radius: 12px;
  line-height: 1.5;
  font-size: 1rem;
}

.message-wrapper.user .message-bubble {
  background: #1890ff;
  color: white;
  border-bottom-right-radius: 4px;
}

.message-wrapper.assistant .message-bubble {
  background: #f0f2f5;
  color: #333;
  border-bottom-left-radius: 4px;
}

.input-area {
  padding: 2rem;
  background: white; /* overlay input area? Or static. Static is better. */
  border-top: 1px solid #eee;
}

.input-wrapper {
  position: relative;
  max-width: 800px;
  margin: 0 auto;
  border: 1px solid #d9d9d9;
  border-radius: 8px;
  padding: 0.5rem;
  display: flex;
  flex-direction: column;
  box-shadow: 0 2px 6px rgba(0, 0, 0, 0.05);
}

.input-wrapper textarea {
  border: none;
  resize: none;
  padding: 0.5rem;
  font-family: inherit;
  font-size: 1rem;
  outline: none;
  min-height: 24px;
  max-height: 200px;
}

.input-wrapper button {
  align-self: flex-end;
  background: #1890ff;
  color: white;
  border: none;
  padding: 0.4rem 1rem;
  border-radius: 4px;
  cursor: pointer;
  font-size: 0.9rem;
  margin-top: 0.5rem;
}

.input-wrapper button:disabled {
  background: #ccc;
  cursor: default;
}

.tool-status {
  font-size: 0.85rem;
  color: #666;
  font-style: italic;
  margin-bottom: 0.5rem;
  padding: 0.25rem 0.5rem;
  background: rgba(0, 0, 0, 0.05);
  border-radius: 4px;
  display: inline-block;
}

.loading-icon {
  display: inline-block;
  width: 12px;
  height: 12px;
  border: 2px solid #666;
  border-top-color: transparent;
  border-radius: 50%;
  animation: spin 1s linear infinite;
  margin-right: 4px;
  vertical-align: -1px;
}

@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}

.loading-history,
.loading-sessions {
  text-align: center;
  padding: 10px;
  color: #999;
  font-size: 0.8rem;
}
</style>
