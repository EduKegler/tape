export interface Program {
  readonly use: () => void
  readonly at: (name: string) => WebGLUniformLocation | null
}

export function createProgram(gl: WebGL2RenderingContext, vertex: string, fragment: string): Program {
  const program = gl.createProgram()
  for (const [type, source] of [
    [gl.VERTEX_SHADER, vertex],
    [gl.FRAGMENT_SHADER, fragment],
  ] as const) {
    const shader = gl.createShader(type)
    if (!shader) throw new Error('WebGL gave no shader')
    gl.shaderSource(shader, source)
    gl.compileShader(shader)
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader) ?? 'compile')
    gl.attachShader(program, shader)
  }
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) ?? 'link')
  const found = new Map<string, WebGLUniformLocation | null>()
  return {
    use: () => gl.useProgram(program),
    at(name) {
      if (!found.has(name)) found.set(name, gl.getUniformLocation(program, name))
      return found.get(name) ?? null
    },
  }
}

export interface Attributes {
  readonly data: Float32Array
  readonly stride: number
  readonly send: (count: number) => void
}

export function createAttributes(
  gl: WebGL2RenderingContext,
  count: number,
  sizes: readonly number[],
  divisor: number,
): Attributes {
  const stride = sizes.reduce((sum, size) => sum + size, 0)
  const vertexArray = gl.createVertexArray()
  const buffer = gl.createBuffer()
  const data = new Float32Array(count * stride)
  gl.bindVertexArray(vertexArray)
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
  gl.bufferData(gl.ARRAY_BUFFER, data.byteLength, gl.DYNAMIC_DRAW)
  let offset = 0
  sizes.forEach((size, index) => {
    gl.enableVertexAttribArray(index)
    gl.vertexAttribPointer(index, size, gl.FLOAT, false, stride * 4, offset * 4)
    gl.vertexAttribDivisor(index, divisor)
    offset += size
  })
  gl.bindVertexArray(null)
  return {
    data,
    stride,
    send(used) {
      gl.bindVertexArray(vertexArray)
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, data, 0, used * stride)
    },
  }
}

/** Chrome and Safari hide the real name behind "WebKit WebGL" unless this extension is asked for. */
export function rendererOf(gl: WebGL2RenderingContext): string {
  const plain = String(gl.getParameter(gl.RENDERER))
  const debug = plain === 'WebKit WebGL' ? gl.getExtension('WEBGL_debug_renderer_info') : null
  return debug ? String(gl.getParameter(debug.UNMASKED_RENDERER_WEBGL)) : plain
}

export interface Sighting {
  /** Reads the picture back and hands over its pixels once the graphics card is done, without stalling a frame. */
  readonly take: (width: number, height: number, draw: () => void) => void
  readonly collect: () => { readonly pixels: Uint8Array; readonly width: number; readonly height: number } | null
}

export function createSighting(gl: WebGL2RenderingContext): Sighting {
  const frame = gl.createFramebuffer()
  const color = gl.createRenderbuffer()
  const depth = gl.createRenderbuffer()
  let pixels = new Uint8Array()
  let width = 0
  let height = 0
  let pending: { readonly fence: WebGLSync; readonly buffer: WebGLBuffer } | null = null
  return {
    take(wide, high, draw) {
      if (pending) return
      gl.bindFramebuffer(gl.FRAMEBUFFER, frame)
      if (wide !== width || high !== height) {
        width = wide
        height = high
        pixels = new Uint8Array(wide * high * 4)
        for (const [buffer, format, place] of [
          [color, gl.RGBA8, gl.COLOR_ATTACHMENT0],
          [depth, gl.DEPTH_COMPONENT16, gl.DEPTH_ATTACHMENT],
        ] as const) {
          gl.bindRenderbuffer(gl.RENDERBUFFER, buffer)
          gl.renderbufferStorage(gl.RENDERBUFFER, format, wide, high)
          gl.framebufferRenderbuffer(gl.FRAMEBUFFER, place, gl.RENDERBUFFER, buffer)
        }
      }
      gl.viewport(0, 0, wide, high)
      draw()
      const buffer = gl.createBuffer()
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, buffer)
      gl.bufferData(gl.PIXEL_PACK_BUFFER, pixels.byteLength, gl.STREAM_READ)
      gl.readPixels(0, 0, wide, high, gl.RGBA, gl.UNSIGNED_BYTE, 0)
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null)
      gl.bindFramebuffer(gl.FRAMEBUFFER, null)
      const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0)
      if (fence) pending = { fence, buffer }
      gl.flush()
    },
    collect() {
      if (!pending) return null
      const { fence, buffer } = pending
      const state = gl.clientWaitSync(fence, 0, 0)
      if (state === gl.TIMEOUT_EXPIRED) return null
      pending = null
      gl.deleteSync(fence)
      if (state !== gl.WAIT_FAILED) {
        gl.bindBuffer(gl.PIXEL_PACK_BUFFER, buffer)
        gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, pixels)
        gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null)
      }
      gl.deleteBuffer(buffer)
      return state === gl.WAIT_FAILED ? null : { pixels, width, height }
    },
  }
}
