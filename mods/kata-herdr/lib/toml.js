// Bundled from smol-toml; closest compared release: 1.4.2, https://github.com/squirrelchat/smol-toml.
// The vendored bundle is not byte-identical to the published package or a locally rebuilt bundle.
/*!
 * Copyright (c) Squirrel Chat et al., All rights reserved.
 * SPDX-License-Identifier: BSD-3-Clause
 *
 * Redistribution and use in source and binary forms, with or without
 * modification, are permitted provided that the following conditions are met:
 *
 * 1. Redistributions of source code must retain the above copyright notice, this
 *    list of conditions and the following disclaimer.
 * 2. Redistributions in binary form must reproduce the above copyright notice,
 *    this list of conditions and the following disclaimer in the
 *    documentation and/or other materials provided with the distribution.
 * 3. Neither the name of the copyright holder nor the names of its contributors
 *    may be used to endorse or promote products derived from this software without
 *    specific prior written permission.
 *
 * THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS" AND
 * ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE IMPLIED
 * WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE
 * DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT HOLDER OR CONTRIBUTORS BE LIABLE
 * FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL
 * DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR
 * SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER
 * CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY,
 * OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE
 * OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.
 */function K(e,n){let l=e.slice(0,n).split(/\r\n|\n|\r/g);return[l.length,l.pop().length+1]}function M(e,n,l){let r=e.split(/\r\n|\n|\r/g),t="",o=(Math.log10(n+1)|0)+1;for(let i=n-1;i<=n+1;i++){let f=r[i-1];if(!f)continue;if(t+=i.toString().padEnd(o," "),t+=":  ",t+=f,t+=`
`,i===n)t+=" ".repeat(o+l+2),t+=`^
`}return t}class c extends Error{line;column;codeblock;constructor(e,n){let[l,r]=K(n.toml,n.ptr),t=M(n.toml,l,r);super(`Invalid TOML document: ${e}

${t}`,n);this.line=l,this.column=r,this.codeblock=t}}/*!
 * Copyright (c) Squirrel Chat et al., All rights reserved.
 * SPDX-License-Identifier: BSD-3-Clause
 *
 * Redistribution and use in source and binary forms, with or without
 * modification, are permitted provided that the following conditions are met:
 *
 * 1. Redistributions of source code must retain the above copyright notice, this
 *    list of conditions and the following disclaimer.
 * 2. Redistributions in binary form must reproduce the above copyright notice,
 *    this list of conditions and the following disclaimer in the
 *    documentation and/or other materials provided with the distribution.
 * 3. Neither the name of the copyright holder nor the names of its contributors
 *    may be used to endorse or promote products derived from this software without
 *    specific prior written permission.
 *
 * THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS" AND
 * ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE IMPLIED
 * WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE
 * DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT HOLDER OR CONTRIBUTORS BE LIABLE
 * FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL
 * DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR
 * SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER
 * CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY,
 * OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE
 * OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.
 */function v(e,n){let l=0;while(e[n-++l]==="\\");return--l&&l%2}function h(e,n=0,l=e.length){let r=e.indexOf(`
`,n);if(e[r-1]==="\r")r--;return r<=l?r:-1}function g(e,n){for(let l=n;l<e.length;l++){let r=e[l];if(r===`
`)return l;if(r==="\r"&&e[l+1]===`
`)return l+1;if(r<" "&&r!=="\t"||r==="")throw new c("control characters are not allowed in comments",{toml:e,ptr:n})}return e.length}function s(e,n,l,r){let t;while((t=e[n])===" "||t==="\t"||!l&&(t===`
`||t==="\r"&&e[n+1]===`
`))n++;return r||t!=="#"?n:s(e,g(e,n),l)}function O(e,n,l,r,t=!1){if(!r)return n=h(e,n),n<0?e.length:n;for(let o=n;o<e.length;o++){let i=e[o];if(i==="#")o=h(e,o);else if(i===l)return o+1;else if(i===r||t&&(i===`
`||i==="\r"&&e[o+1]===`
`))return o}throw new c("cannot find end of structure",{toml:e,ptr:n})}function b(e,n){let l=e[n],r=l===e[n+1]&&e[n+1]===e[n+2]?e.slice(n,n+3):l;n+=r.length-1;do n=e.indexOf(r,++n);while(n>-1&&l!=="'"&&v(e,n));if(n>-1){if(n+=r.length,r.length>1){if(e[n]===l)n++;if(e[n]===l)n++}}return n}/*!
 * Copyright (c) Squirrel Chat et al., All rights reserved.
 * SPDX-License-Identifier: BSD-3-Clause
 *
 * Redistribution and use in source and binary forms, with or without
 * modification, are permitted provided that the following conditions are met:
 *
 * 1. Redistributions of source code must retain the above copyright notice, this
 *    list of conditions and the following disclaimer.
 * 2. Redistributions in binary form must reproduce the above copyright notice,
 *    this list of conditions and the following disclaimer in the
 *    documentation and/or other materials provided with the distribution.
 * 3. Neither the name of the copyright holder nor the names of its contributors
 *    may be used to endorse or promote products derived from this software without
 *    specific prior written permission.
 *
 * THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS" AND
 * ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE IMPLIED
 * WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE
 * DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT HOLDER OR CONTRIBUTORS BE LIABLE
 * FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL
 * DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR
 * SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER
 * CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY,
 * OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE
 * OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.
 */var G=/^(\d{4}-\d{2}-\d{2})?[T ]?(?:(\d{2}):\d{2}:\d{2}(?:\.\d+)?)?(Z|[-+]\d{2}:\d{2})?$/i;class w extends Date{#n=!1;#t=!1;#e=null;constructor(e){let n=!0,l=!0,r="Z";if(typeof e==="string"){let t=e.match(G);if(t){if(!t[1])n=!1,e=`0000-01-01T${e}`;if(l=!!t[2],l&&e[10]===" "&&(e=e.replace(" ","T")),t[2]&&+t[2]>23)e="";else if(r=t[3]||null,e=e.toUpperCase(),!r&&l)e+="Z"}else e=""}super(e);if(!isNaN(this.getTime()))this.#n=n,this.#t=l,this.#e=r}isDateTime(){return this.#n&&this.#t}isLocal(){return!this.#n||!this.#t||!this.#e}isDate(){return this.#n&&!this.#t}isTime(){return this.#t&&!this.#n}isValid(){return this.#n||this.#t}toISOString(){let e=super.toISOString();if(this.isDate())return e.slice(0,10);if(this.isTime())return e.slice(11,23);if(this.#e===null)return e.slice(0,-1);if(this.#e==="Z")return e;let n=+this.#e.slice(1,3)*60+ +this.#e.slice(4,6);return n=this.#e[0]==="-"?n:-n,new Date(this.getTime()-n*60000).toISOString().slice(0,-1)+this.#e}static wrapAsOffsetDateTime(e,n="Z"){let l=new w(e);return l.#e=n,l}static wrapAsLocalDateTime(e){let n=new w(e);return n.#e=null,n}static wrapAsLocalDate(e){let n=new w(e);return n.#t=!1,n.#e=null,n}static wrapAsLocalTime(e){let n=new w(e);return n.#n=!1,n.#e=null,n}}/*!
 * Copyright (c) Squirrel Chat et al., All rights reserved.
 * SPDX-License-Identifier: BSD-3-Clause
 *
 * Redistribution and use in source and binary forms, with or without
 * modification, are permitted provided that the following conditions are met:
 *
 * 1. Redistributions of source code must retain the above copyright notice, this
 *    list of conditions and the following disclaimer.
 * 2. Redistributions in binary form must reproduce the above copyright notice,
 *    this list of conditions and the following disclaimer in the
 *    documentation and/or other materials provided with the distribution.
 * 3. Neither the name of the copyright holder nor the names of its contributors
 *    may be used to endorse or promote products derived from this software without
 *    specific prior written permission.
 *
 * THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS" AND
 * ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE IMPLIED
 * WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE
 * DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT HOLDER OR CONTRIBUTORS BE LIABLE
 * FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL
 * DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR
 * SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER
 * CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY,
 * OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE
 * OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.
 */var U=/^((0x[0-9a-fA-F](_?[0-9a-fA-F])*)|(([+-]|0[ob])?\d(_?\d)*))$/,X=/^[+-]?\d(_?\d)*(\.\d(_?\d)*)?([eE][+-]?\d(_?\d)*)?$/,Y=/^[+-]?0[0-9_]/,q=/^[0-9a-f]{4,8}$/i,A={b:"\b",t:"\t",n:`
`,f:"\f",r:"\r",'"':'"',"\\":"\\"};function E(e,n=0,l=e.length){let r=e[n]==="'",t=e[n++]===e[n]&&e[n]===e[n+1];if(t){if(l-=2,e[n+=2]==="\r")n++;if(e[n]===`
`)n++}let o=0,i,f="",u=n;while(n<l-1){let a=e[n++];if(a===`
`||a==="\r"&&e[n]===`
`){if(!t)throw new c("newlines are not allowed in strings",{toml:e,ptr:n-1})}else if(a<" "&&a!=="\t"||a==="")throw new c("control characters are not allowed in strings",{toml:e,ptr:n-1});if(i){if(i=!1,a==="u"||a==="U"){let d=e.slice(n,n+=a==="u"?4:8);if(!q.test(d))throw new c("invalid unicode escape",{toml:e,ptr:o});try{f+=String.fromCodePoint(parseInt(d,16))}catch{throw new c("invalid unicode escape",{toml:e,ptr:o})}}else if(t&&(a===`
`||a===" "||a==="\t"||a==="\r")){if(n=s(e,n-1,!0),e[n]!==`
`&&e[n]!=="\r")throw new c("invalid escape: only line-ending whitespace may be escaped",{toml:e,ptr:o});n=s(e,n)}else if(a in A)f+=A[a];else throw new c("unrecognized escape sequence",{toml:e,ptr:o});u=n}else if(!r&&a==="\\")o=n-1,i=!0,f+=e.slice(u,o)}return f+e.slice(u,l-1)}function D(e,n,l,r){if(e==="true")return!0;if(e==="false")return!1;if(e==="-inf")return-1/0;if(e==="inf"||e==="+inf")return 1/0;if(e==="nan"||e==="+nan"||e==="-nan")return NaN;if(e==="-0")return r?0n:0;let t=U.test(e);if(t||X.test(e)){if(Y.test(e))throw new c("leading zeroes are not allowed",{toml:n,ptr:l});e=e.replace(/_/g,"");let i=+e;if(isNaN(i))throw new c("invalid number",{toml:n,ptr:l});if(t){if((t=!Number.isSafeInteger(i))&&!r)throw new c("integer value cannot be represented losslessly",{toml:n,ptr:l});if(t||r===!0)i=BigInt(e)}return i}let o=new w(e);if(!o.isValid())throw new c("invalid value",{toml:n,ptr:l});return o}/*!
 * Copyright (c) Squirrel Chat et al., All rights reserved.
 * SPDX-License-Identifier: BSD-3-Clause
 *
 * Redistribution and use in source and binary forms, with or without
 * modification, are permitted provided that the following conditions are met:
 *
 * 1. Redistributions of source code must retain the above copyright notice, this
 *    list of conditions and the following disclaimer.
 * 2. Redistributions in binary form must reproduce the above copyright notice,
 *    this list of conditions and the following disclaimer in the
 *    documentation and/or other materials provided with the distribution.
 * 3. Neither the name of the copyright holder nor the names of its contributors
 *    may be used to endorse or promote products derived from this software without
 *    specific prior written permission.
 *
 * THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS" AND
 * ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE IMPLIED
 * WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE
 * DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT HOLDER OR CONTRIBUTORS BE LIABLE
 * FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL
 * DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR
 * SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER
 * CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY,
 * OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE
 * OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.
 */function F(e,n,l,r){let t=e.slice(n,l),o=t.indexOf("#");if(o>-1)g(e,o),t=t.slice(0,o);let i=t.trimEnd();if(!r){let f=t.indexOf(`
`,i.length);if(f>-1)throw new c("newlines are not allowed in inline tables",{toml:e,ptr:n+f})}return[i,o]}function p(e,n,l,r,t){if(r===0)throw new c("document contains excessively nested structures. aborting.",{toml:e,ptr:n});let o=e[n];if(o==="["||o==="{"){let[u,a]=o==="["?C(e,n,r,t):V(e,n,r,t),d=l?O(e,a,",",l):a;if(a-d&&l==="}"){let m=h(e,a,d);if(m>-1)throw new c("newlines are not allowed in inline tables",{toml:e,ptr:m})}return[u,d]}let i;if(o==='"'||o==="'"){i=b(e,n);let u=E(e,n,i);if(l){if(i=s(e,i,l!=="]"),e[i]&&e[i]!==","&&e[i]!==l&&e[i]!==`
`&&e[i]!=="\r")throw new c("unexpected character encountered",{toml:e,ptr:i});i+=+(e[i]===",")}return[u,i]}i=O(e,n,",",l);let f=F(e,n,i-+(e[i-1]===","),l==="]");if(!f[0])throw new c("incomplete key-value declaration: no value specified",{toml:e,ptr:n});if(l&&f[1]>-1)i=s(e,n+f[1]),i+=+(e[i]===",");return[D(f[0],e,n,t),i]}/*!
 * Copyright (c) Squirrel Chat et al., All rights reserved.
 * SPDX-License-Identifier: BSD-3-Clause
 *
 * Redistribution and use in source and binary forms, with or without
 * modification, are permitted provided that the following conditions are met:
 *
 * 1. Redistributions of source code must retain the above copyright notice, this
 *    list of conditions and the following disclaimer.
 * 2. Redistributions in binary form must reproduce the above copyright notice,
 *    this list of conditions and the following disclaimer in the
 *    documentation and/or other materials provided with the distribution.
 * 3. Neither the name of the copyright holder nor the names of its contributors
 *    may be used to endorse or promote products derived from this software without
 *    specific prior written permission.
 *
 * THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS" AND
 * ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE IMPLIED
 * WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE
 * DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT HOLDER OR CONTRIBUTORS BE LIABLE
 * FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL
 * DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR
 * SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER
 * CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY,
 * OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE
 * OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.
 */var J=/^[a-zA-Z0-9-_]+[ \t]*$/;function T(e,n,l="="){let r=n-1,t=[],o=e.indexOf(l,n);if(o<0)throw new c("incomplete key-value: cannot find end of key",{toml:e,ptr:n});do{let i=e[n=++r];if(i!==" "&&i!=="\t")if(i==='"'||i==="'"){if(i===e[n+1]&&i===e[n+2])throw new c("multiline strings are not allowed in keys",{toml:e,ptr:n});let f=b(e,n);if(f<0)throw new c("unfinished string encountered",{toml:e,ptr:n});r=e.indexOf(".",f);let u=e.slice(f,r<0||r>o?o:r),a=h(u);if(a>-1)throw new c("newlines are not allowed in keys",{toml:e,ptr:n+r+a});if(u.trimStart())throw new c("found extra tokens after the string part",{toml:e,ptr:f});if(o<f){if(o=e.indexOf(l,f),o<0)throw new c("incomplete key-value: cannot find end of key",{toml:e,ptr:n})}t.push(E(e,n,f))}else{r=e.indexOf(".",n);let f=e.slice(n,r<0||r>o?o:r);if(!J.test(f))throw new c("only letter, numbers, dashes and underscores are allowed in keys",{toml:e,ptr:n});t.push(f.trimEnd())}}while(r+1&&r<o);return[t,s(e,o+1,!0,!0)]}function V(e,n,l,r){let t={},o=new Set,i,f=0;n++;while((i=e[n++])!=="}"&&i){let u={toml:e,ptr:n-1};if(i===`
`)throw new c("newlines are not allowed in inline tables",u);else if(i==="#")throw new c("inline tables cannot contain comments",u);else if(i===",")throw new c("expected key-value, found comma",u);else if(i!==" "&&i!=="\t"){let a,d=t,m=!1,[I,j]=T(e,n-1);for(let x=0;x<I.length;x++){if(x)d=m?d[a]:d[a]={};if(a=I[x],(m=Object.hasOwn(d,a))&&(typeof d[a]!=="object"||o.has(d[a])))throw new c("trying to redefine an already defined value",{toml:e,ptr:n});if(!m&&a==="__proto__")Object.defineProperty(d,a,{enumerable:!0,configurable:!0,writable:!0})}if(m)throw new c("trying to redefine an already defined value",{toml:e,ptr:n});let[N,z]=p(e,j,"}",l-1,r);o.add(N),d[a]=N,n=z,f=e[n-1]===","?n-1:0}}if(f)throw new c("trailing commas are not allowed in inline tables",{toml:e,ptr:f});if(!i)throw new c("unfinished table encountered",{toml:e,ptr:n});return[t,n]}function C(e,n,l,r){let t=[],o;n++;while((o=e[n++])!=="]"&&o)if(o===",")throw new c("expected value, found comma",{toml:e,ptr:n-1});else if(o==="#")n=g(e,n);else if(o!==" "&&o!=="\t"&&o!==`
`&&o!=="\r"){let i=p(e,n-1,"]",l-1,r);t.push(i[0]),n=i[1]}if(!o)throw new c("unfinished array encountered",{toml:e,ptr:n});return[t,n]}/*!
 * Copyright (c) Squirrel Chat et al., All rights reserved.
 * SPDX-License-Identifier: BSD-3-Clause
 *
 * Redistribution and use in source and binary forms, with or without
 * modification, are permitted provided that the following conditions are met:
 *
 * 1. Redistributions of source code must retain the above copyright notice, this
 *    list of conditions and the following disclaimer.
 * 2. Redistributions in binary form must reproduce the above copyright notice,
 *    this list of conditions and the following disclaimer in the
 *    documentation and/or other materials provided with the distribution.
 * 3. Neither the name of the copyright holder nor the names of its contributors
 *    may be used to endorse or promote products derived from this software without
 *    specific prior written permission.
 *
 * THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS" AND
 * ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE IMPLIED
 * WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE
 * DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT HOLDER OR CONTRIBUTORS BE LIABLE
 * FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL
 * DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR
 * SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER
 * CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY,
 * OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE
 * OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.
 */function L(e,n,l,r){let t=n,o=l,i,f=!1,u;for(let a=0;a<e.length;a++){if(a){if(t=f?t[i]:t[i]={},o=(u=o[i]).c,r===0&&(u.t===1||u.t===2))return null;if(u.t===2){let d=t.length-1;t=t[d],o=o[d].c}}if(i=e[a],(f=Object.hasOwn(t,i))&&o[i]?.t===0&&o[i]?.d)return null;if(!f){if(i==="__proto__")Object.defineProperty(t,i,{enumerable:!0,configurable:!0,writable:!0}),Object.defineProperty(o,i,{enumerable:!0,configurable:!0,writable:!0});o[i]={t:a<e.length-1&&r===2?3:r,d:!1,i:0,c:{}}}}if(u=o[i],u.t!==r&&!(r===1&&u.t===3))return null;if(r===2){if(!u.d)u.d=!0,t[i]=[];t[i].push(t={}),u.c[u.i++]=u={t:1,d:!1,i:0,c:{}}}if(u.d)return null;if(u.d=!0,r===1)t=f?t[i]:t[i]={};else if(r===0&&f)return null;return[i,t,u.c]}function P(e,{maxDepth:n=1000,integersAsBigInt:l}={}){let r={},t={},o=r,i=t;for(let f=s(e,0);f<e.length;){if(e[f]==="["){let u=e[++f]==="[",a=T(e,f+=+u,"]");if(u){if(e[a[1]-1]!=="]")throw new c("expected end of table declaration",{toml:e,ptr:a[1]-1});a[1]++}let d=L(a[0],r,t,u?2:1);if(!d)throw new c("trying to redefine an already defined table or value",{toml:e,ptr:f});i=d[2],o=d[1],f=a[1]}else{let u=T(e,f),a=L(u[0],o,i,0);if(!a)throw new c("trying to redefine an already defined table or value",{toml:e,ptr:f});let d=p(e,u[1],void 0,n,l);a[1][a[0]]=d[0],f=d[1]}if(f=s(e,f,!0),e[f]&&e[f]!==`
`&&e[f]!=="\r")throw new c("each key-value declaration must be followed by an end-of-line",{toml:e,ptr:f});f=s(e,f)}return r}/*!
 * Copyright (c) Squirrel Chat et al., All rights reserved.
 * SPDX-License-Identifier: BSD-3-Clause
 *
 * Redistribution and use in source and binary forms, with or without
 * modification, are permitted provided that the following conditions are met:
 *
 * 1. Redistributions of source code must retain the above copyright notice, this
 *    list of conditions and the following disclaimer.
 * 2. Redistributions in binary form must reproduce the above copyright notice,
 *    this list of conditions and the following disclaimer in the
 *    documentation and/or other materials provided with the distribution.
 * 3. Neither the name of the copyright holder nor the names of its contributors
 *    may be used to endorse or promote products derived from this software without
 *    specific prior written permission.
 *
 * THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS" AND
 * ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE IMPLIED
 * WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE
 * DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT HOLDER OR CONTRIBUTORS BE LIABLE
 * FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL
 * DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR
 * SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER
 * CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY,
 * OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE
 * OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.
 */var R=/^[a-z0-9-_]+$/i;function y(e){let n=typeof e;if(n==="object"){if(Array.isArray(e))return"array";if(e instanceof Date)return"date"}return n}function H(e){for(let n=0;n<e.length;n++)if(y(e[n])!=="object")return!1;return e.length!=0}function _(e){return JSON.stringify(e).replace(/\x7f/g,"\\u007f")}function S(e,n,l,r){if(l===0)throw Error("Could not stringify the object: maximum object depth exceeded");if(n==="number"){if(isNaN(e))return"nan";if(e===1/0)return"inf";if(e===-1/0)return"-inf";if(r&&Number.isInteger(e))return e.toFixed(1);return e.toString()}if(n==="bigint"||n==="boolean")return e.toString();if(n==="string")return _(e);if(n==="date"){if(isNaN(e.getTime()))throw TypeError("cannot serialize invalid date");return e.toISOString()}if(n==="object")return Q(e,l,r);if(n==="array")return W(e,l,r)}function Q(e,n,l){let r=Object.keys(e);if(r.length===0)return"{}";let t="{ ";for(let o=0;o<r.length;o++){let i=r[o];if(o)t+=", ";t+=R.test(i)?i:_(i),t+=" = ",t+=S(e[i],y(e[i]),n-1,l)}return t+" }"}function W(e,n,l){if(e.length===0)return"[]";let r="[ ";for(let t=0;t<e.length;t++){if(t)r+=", ";if(e[t]===null||e[t]===void 0)throw TypeError("arrays cannot contain null or undefined values");r+=S(e[t],y(e[t]),n-1,l)}return r+" ]"}function B(e,n,l,r){if(l===0)throw Error("Could not stringify the object: maximum object depth exceeded");let t="";for(let o=0;o<e.length;o++)t+=`[[${n}]]
`,t+=k(e[o],n,l,r),t+=`

`;return t}function k(e,n,l,r){if(l===0)throw Error("Could not stringify the object: maximum object depth exceeded");let t="",o="",i=Object.keys(e);for(let f=0;f<i.length;f++){let u=i[f];if(e[u]!==null&&e[u]!==void 0){let a=y(e[u]);if(a==="symbol"||a==="function")throw TypeError(`cannot serialize values of type '${a}'`);let d=R.test(u)?u:_(u);if(a==="array"&&H(e[u]))o+=B(e[u],n?`${n}.${d}`:d,l-1,r);else if(a==="object"){let m=n?`${n}.${d}`:d;o+=`[${m}]
`,o+=k(e[u],m,l-1,r),o+=`

`}else t+=d,t+=" = ",t+=S(e[u],a,l,r),t+=`
`}}return`${t}
${o}`.trim()}function Z(e,{maxDepth:n=1000,numbersAsFloat:l=!1}={}){if(y(e)!=="object")throw TypeError("stringify can only be called with an object");return k(e,"",n,l)}/*!
 * Copyright (c) Squirrel Chat et al., All rights reserved.
 * SPDX-License-Identifier: BSD-3-Clause
 *
 * Redistribution and use in source and binary forms, with or without
 * modification, are permitted provided that the following conditions are met:
 *
 * 1. Redistributions of source code must retain the above copyright notice, this
 *    list of conditions and the following disclaimer.
 * 2. Redistributions in binary form must reproduce the above copyright notice,
 *    this list of conditions and the following disclaimer in the
 *    documentation and/or other materials provided with the distribution.
 * 3. Neither the name of the copyright holder nor the names of its contributors
 *    may be used to endorse or promote products derived from this software without
 *    specific prior written permission.
 *
 * THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS" AND
 * ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE IMPLIED
 * WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE
 * DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT HOLDER OR CONTRIBUTORS BE LIABLE
 * FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL
 * DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR
 * SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER
 * CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY,
 * OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE
 * OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.
 */var Ne={parse:P,stringify:Z,TomlDate:w,TomlError:c};export{w as TomlDate,c as TomlError,Ne as default,P as parse,Z as stringify};
