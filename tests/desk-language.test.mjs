import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {editDemo,readDemo} from '../product/client/demo-core.js'
import {sameDemoAction} from '../product/client/demo-desk.js'
import {buildDemo} from '../product/scripts/demo-page.mjs'

const client=name=>readFileSync(new URL('../product/client/'+name,import.meta.url),'utf8')
const includes=(text,words)=>words.forEach(word=>assert.ok(text.includes(word),'Missing '+word))

test('重复点当前步骤、格式、匿名或分隔符不触发重绘；主动改变仍会生效',()=>{
  for(const step of ['stitch','redact','excerpt','export'])
    for(const mode of ['long','slices','pdf'])
      for(const code of [10,21,42,60,61,62,70])
        for(const anonymous of [false,true]){
          const state=readDemo({step,mode,code,anonymous})
          for(const key of ['step','mode','separator']){
            assert.equal(sameDemoAction(key,editDemo(state,key,state[key]),state),true)
          }
          const differentCases=[
            ['step',step==='export'?'excerpt':'export'],
            ['mode',mode==='pdf'?'long':'pdf'],
            ['separator',state.separator==='line'?'dots':'line']
          ]
          for(const [key,target] of differentCases)
            assert.equal(sameDemoAction(key,editDemo(state,key,target),state),false)
          for(const value of [true,false]){
            assert.equal(sameDemoAction('mask',editDemo(state,'anonymous',value),state),anonymous===value)
            assert.equal(sameDemoAction('raw',value,state,value),true)
            assert.equal(sameDemoAction('raw',value,state,!value),false)
          }
          for(const key of ['toggle','seam','inspect','retry','prev','next'])
            assert.equal(sameDemoAction(key,state,state),false,key)
        }
})

test('访客与会员示例使用同一动作标签，未匿名的预览与下载仍明确标明状态',()=>{
  for(const member of [false,true]){
    const built=buildDemo({member})
    includes(built,['查看匿名','应用匿名','取消匿名','原头像、昵称等信息','选择保留的问答','每段单独成图','-未匿名','下载本张','重新生成'])
    assert.doesNotMatch(built,/一键匿名|分张时每段单独成页，不重复画分隔线/)
  }
})

test('工作台、命令和帮助使用同一选段词；项目密码及原图提示仍可查',()=>{
  includes(client('index.html'),['选择成品片段','>选段<'])
  includes(client('navigation.js'),["'excerpt','选段'",'部分内容可能重新显示'])
  includes(client('excerpt.js'),['只留选段','应用选段','现有遮挡保留',"?'移除选段':'应用选段'"])
  assert.doesNotMatch(client('excerpt.js'),/submit\.textContent[^;]+应用摘录/)
  includes(client('help.js'),['「选段」','「应用选段」','「检查导出文字」'])
  includes(client('projects.js'),['项目密码与登录密码分开','项目密码无法找回','未遮挡的源图','项目名、时间和大小可见'])
})

test('导出及时提示问题及恢复操作；关闭诊断不等于无风险',()=>{
  includes(client('export.js'),['重新计算手动分页','检查导出文字','检查分页','逐屏检查','未设置遮挡','关闭其他标签页后重试','下载全部 ZIP','下载本张'])
  includes(client('share-review.js'),['本屏未能载入','重新载入','补充遮挡','看过，下一屏','检查范围：成片正文'])
  includes(client('app.js'),['未保存的编辑将丢失','保留设备上的原图','之前省略的片段会重新出现','重新选段'])
})
