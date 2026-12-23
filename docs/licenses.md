# 라이선스

## 인체 모델

[BodyParts3D 4.0](https://dbarchive.biosciencedbc.jp/en/bodyparts3d/desc.html)을 [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)에 따라 씁니다.

원저작자가 배포 문서(README_e.html, 2025-02-27)에서 요구하는 크레딧 문구입니다.

> BodyParts3D, © The Database Center for Life Science licensed under CC Attribution 4.0 International

바꾼 내용

- 피부, 근육, 뼈에서 필요한 부위만 뽑았습니다.
- 몸통은 가슴 중간에서, 팔은 위팔 중간에서 잘랐습니다.
- 피부와 일부 근육은 면을 나눠 매끈하게 하고, 근육과 뼈는 면 수를 줄였습니다.
- 단위와 축을 바꾸고 GLB 하나로 합쳤습니다. 색은 새로 정했습니다.

`public/models/body.glb`와 `public/models/meta.json`은 이 데이터로 만든 파일입니다. 이 파일을 다시 배포할 때도 위 크레딧, 라이선스 링크, 바꾼 내용을 함께 적어야 합니다.

논문: Mitsuhashi N, Fujieda K, Tamura T, Kawamoto S, Takagi T, Okubo K. BodyParts3D: 3D structure database for anatomical concepts. Nucleic Acids Res. 2008. PMID 18835852.

## 화면에 쓰는 패키지

| 패키지 | 버전 | 라이선스 |
|---|---|---|
| react, react-dom | 19.3.1 | MIT |
| three | 0.188.0 | MIT |
| @react-three/fiber | 9.8.2 | MIT |
| @react-three/drei | 10.7.9 | MIT |
| three-mesh-bvh | 0.10.1 | MIT |
| zustand | 5.1.1 | MIT |
| pretendard (글꼴) | 1.3.9 | SIL OFL 1.1 |

## 개발에 쓰는 패키지

| 패키지 | 버전 | 라이선스 |
|---|---|---|
| vite | 8.4.5 | MIT |
| @vitejs/plugin-react | 6.4.0 | MIT |
| typescript | 7.1.2 | Apache-2.0 |
| @gltf-transform/cli | 4.5.1 | MIT |
| @types/react, @types/react-dom, @types/three | 19.3.4, 19.3.0, 0.188.0 | MIT |

간접 의존성은 `package-lock.json`의 `license` 항목에서 볼 수 있습니다. LGPL-3.0(sharp의 libvips)과 MPL-2.0(lightningcss)은 개발 도구에만 들어 있습니다.
