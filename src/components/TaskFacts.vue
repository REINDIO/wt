<script setup>
import { feeTag, reviewTag } from '../utils/helpers.js'

defineProps({
  task: {
    type: Object,
    required: true,
  },
})
</script>

<template>
  <p class="text-sm">
    {{
      String(task.tags || '')
        .split(/[,，#]+/)
        .filter(Boolean)
        .map((x) => '#' + x.trim())
        .join(' ')
    }}
  </p>
  <dl class="my-4 grid grid-cols-[85px_1fr] sm:grid-cols-[110px_1fr] gap-x-2 gap-y-2 text-[13px]">
    <template v-if="task.type === 'personal'">
      <dt class="text-[#777777]">開放期間</dt>
      <dd class="m-0 whitespace-pre-wrap break-words">
        {{ task.openFrom || '未設定' }} ～ {{ task.openUntil || '未設定' }}
      </dd>

      <dt class="text-[#777777]">完成條件</dt>
      <dd class="m-0 whitespace-pre-wrap break-words">
        {{ task.condition || '依內容完成一次' }}
      </dd>

      <template v-if="task.duration">
        <dt class="text-[#777777]">建議時間</dt>
        <dd class="m-0 whitespace-pre-wrap break-words">{{ task.duration }}</dd>
      </template>

      <template v-if="task.estimatedCost">
        <dt class="text-[#777777]">預估自行花費</dt>
        <dd class="m-0 whitespace-pre-wrap break-words">{{ task.estimatedCost }}</dd>
      </template>
    </template>

    <template v-else>
      <dt>報名期間</dt>
      <dd>
        {{
          task.closed
            ? '停止招募'
            : (task.registrationStart || '發布起') +
              ' ～ ' +
              (task.deadline || task.endAt || '無期限')
        }}
      </dd>
      <dt class="text-[#777777]">時間</dt>
      <dd class="m-0 whitespace-pre-wrap break-words">
        {{ task.startAt || task.date }}{{ task.endAt ? ' ～ ' + task.endAt : '' }}
      </dd>

      <dt class="text-[#777777]">費用</dt>
      <dd class="m-0 whitespace-pre-wrap break-words">{{ feeTag(task, true) }}</dd>

      <dt class="text-[#777777]">加入方式</dt>
      <dd class="m-0 whitespace-pre-wrap break-words">{{ reviewTag(task) }}</dd>

      <template v-if="task.genderRule">
        <dt class="text-[#777777]">性別條件</dt>
        <dd class="m-0 whitespace-pre-wrap break-words">{{ task.genderRule }}</dd>
      </template>

      <template v-if="task.minAge || task.maxAge">
        <dt class="text-[#777777]">年齡條件</dt>
        <dd class="m-0 whitespace-pre-wrap break-words">
          {{ task.minAge || 0 }}～{{ task.maxAge || '不限' }} 歲
        </dd>
      </template>
    </template>

    <template v-if="task.region">
      <dt class="text-[#777777]">地區</dt>
      <dd class="m-0 whitespace-pre-wrap break-words">{{ task.region }}</dd>
    </template>

    <template v-if="task.equipment">
      <dt class="text-[#777777]">攜帶／準備</dt>
      <dd class="m-0 whitespace-pre-wrap break-words">{{ task.equipment }}</dd>
    </template>

    <template v-if="task.restrictions">
      <dt class="text-[#777777]">注意事項／限制</dt>
      <dd class="m-0 whitespace-pre-wrap break-words">{{ task.restrictions }}</dd>
    </template>
  </dl>
</template>
