import test from 'node:test'
import assert from 'node:assert/strict'
import { safeMediaUrl } from '../src/utils/security.ts'

test('safeMediaUrl blocks XSS and unsafe URL schemes', () => {
  assert.equal(safeMediaUrl('javascript:alert(1)'), '')
  assert.equal(safeMediaUrl('JAVASCRIPT:alert(1)'), '')
  assert.equal(safeMediaUrl('data:text/html,<script>alert(1)</script>'), '')
  assert.equal(safeMediaUrl('data:image/svg+xml;base64,PHN2Zz4='), '')
  assert.equal(safeMediaUrl('//evil.example/a.png'), '')
  assert.equal(safeMediaUrl('http://insecure.example/a.png'), '')
})

test('safeMediaUrl allows safe https, relative, localhost, and raster data images', () => {
  assert.equal(safeMediaUrl('https://cdn.example.com/photo.jpg'), 'https://cdn.example.com/photo.jpg')
  assert.equal(safeMediaUrl('/api/media/123'), '/api/media/123')
  assert.equal(safeMediaUrl('./icons/icon-192x192.png'), './icons/icon-192x192.png')
  assert.equal(safeMediaUrl('http://localhost:8080/api/media/1'), 'http://localhost:8080/api/media/1')
  assert.equal(
    safeMediaUrl('data:image/jpeg;base64,/9j/4AAQ'),
    'data:image/jpeg;base64,/9j/4AAQ',
  )
})
