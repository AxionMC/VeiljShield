<script setup>
import{computed}from'vue';
const props=defineProps({points:{type:Array,default:()=>[]}});
const maximum=computed(()=>Math.max(4,...props.points.map(p=>p.count)));
const coords=computed(()=>props.points.map((p,i)=>({x:42+i*88,y:166-p.count/maximum.value*126,...p})));
const line=computed(()=>coords.value.map((p,i)=>(i?'L':'M')+p.x+','+p.y).join(' '));
const area=computed(()=>coords.value.length?line.value+' L'+coords.value.at(-1).x+',166 L42,166 Z':'');
</script>
<template><div class="activity-chart" role="img" :aria-label="'过去七天成功登录数：'+points.map(p=>p.day+' '+p.count).join('，')"><svg viewBox="0 0 610 210" class="chart-svg"><defs><linearGradient id="activity-fill" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#7565ed" stop-opacity=".22"/><stop offset="1" stop-color="#7565ed" stop-opacity="0"/></linearGradient></defs><g v-for="tick in [0,1,2,3]" :key="tick"><line x1="40" :y1="166-tick*42" x2="580" :y2="166-tick*42" stroke="#eceef5" stroke-dasharray="4 5"/><text x="10" :y="170-tick*42" fill="#929aad" font-size="11">{{Math.round(maximum*tick/3)}}</text></g><path :d="area" fill="url(#activity-fill)"/><path :d="line" fill="none" stroke="#7867ee" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/><g v-for="point in coords" :key="point.day"><circle :cx="point.x" :cy="point.y" r="4" fill="white" stroke="#7867ee" stroke-width="2"><title>{{point.day}}：{{point.count}} 次</title></circle><text :x="point.x" y="198" text-anchor="middle" fill="#929aad" font-size="11">{{point.day.slice(5).replace('-','/')}}</text></g></svg></div></template>
