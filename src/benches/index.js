// 实验注册表：ready 为 true 的实验可以进入
import lever from './lever.js';
import friction from './friction.js';
import incline from './incline.js';
import buoyancy from './buoyancy.js';
import energy from './energy.js';
import assembly from './assembly.js';
import newton2 from './newton2.js';

export const BENCHES = [
  { id: 'lever', name: '探究杠杆的平衡条件', grade: '初中', goal: '找出杠杆平衡时动力、动力臂、阻力、阻力臂之间的关系。', module: lever, ready: true },
  { id: 'friction', name: '探究影响滑动摩擦力大小的因素', grade: '初中', goal: '滑动摩擦力的大小与哪些因素有关？', module: friction, ready: true },
  { id: 'incline', name: '探究斜面的机械效率', grade: '初中', goal: '斜面的机械效率与哪些因素有关？', module: incline, ready: true },
  { id: 'buoyancy', name: '验证阿基米德原理', grade: '初中', goal: '浸在液体中的物体受到的浮力，与它排开的液体所受的重力有什么关系？', module: buoyancy, ready: true },
  { id: 'energy', name: '探究动能和势能的大小与哪些因素有关', grade: '初中', goal: '动能、重力势能的大小与哪些因素有关？', module: energy, ready: true },
  { id: 'assembly', name: '自由组装：杠杆', grade: '初中', goal: '自己把支架、杠杆尺和钩码组装起来，找出杠杆平衡时动力、动力臂、阻力、阻力臂之间的关系。', module: assembly, ready: true },
  { id: 'newton2', name: '探究加速度与力、质量的关系', grade: '高中', goal: '物体的加速度与它受到的力、它的质量有什么关系？', module: newton2, ready: true },
  { id: 'projectile', name: '探究平抛运动的特点', grade: '高中', goal: '平抛运动在水平方向和竖直方向各有什么规律？', ready: false },
  { id: 'pendulum', name: '探究单摆周期与哪些因素有关', grade: '高中', goal: '单摆的周期与摆长、振幅、摆球质量有什么关系？', ready: false },
  { id: 'mech-conservation', name: '验证机械能守恒定律', grade: '高中', goal: '物体下落时，减少的重力势能是否等于增加的动能？', ready: false },
  { id: 'momentum', name: '验证动量守恒定律', grade: '高中', goal: '碰撞前后，系统的总动量是否保持不变？', ready: false },
];

export const getBench = (id) => BENCHES.find((b) => b.id === id && b.ready)?.module || null;
